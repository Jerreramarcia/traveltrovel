import { describe, expect, it } from "vitest";
import type { FileStorage, PendingDeletions } from "./file-storage.js";
import { InMemoryFileStorage } from "./in-memory-file-storage.js";
import { withDeleteRetry } from "./retrying-file-storage.js";

const bytes = new Uint8Array([1]).buffer;
const meta = { contentType: "image/jpeg", size: 1 };

/** `FileStorage` cuyo `delete` falla las veces que se pida (y las claves que se pidan). */
function flaky(failures: { times: number } | { keys: Set<string> }) {
  const inner = new InMemoryFileStorage();
  let calls = 0;
  const storage: FileStorage = {
    put: (key, body, m) => inner.put(key, body, m),
    get: (key, range) => inner.get(key, range),
    copy: (from, to) => inner.copy(from, to),
    deletePrefix: (prefix) => inner.deletePrefix(prefix),
    delete: async (key) => {
      calls += 1;
      const fails = "times" in failures ? calls <= failures.times : failures.keys.has(key);
      if (fails) throw new Error("R2 caído");
      await inner.delete(key);
    },
  };
  return { storage, inner, calls: () => calls };
}

function memoryPending(): PendingDeletions & { keys: string[] } {
  const keys: string[] = [];
  return {
    keys,
    add: (key) => {
      if (!keys.includes(key)) keys.push(key);
      return Promise.resolve();
    },
    take: (limit) => Promise.resolve(keys.slice(0, limit)),
    remove: (key) => {
      const at = keys.indexOf(key);
      if (at >= 0) keys.splice(at, 1);
      return Promise.resolve();
    },
  };
}

const noWait = { sleep: () => Promise.resolve() };

describe("withDeleteRetry", () => {
  it("get con rango y copy pasan tal cual al almacén", async () => {
    const { storage, inner } = flaky({ times: 0 });
    const wrapped = withDeleteRetry(storage);
    await inner.put("a", new Uint8Array([1, 2, 3, 4]).buffer, meta);
    const part = await wrapped.get("a", { offset: 1, length: 2 });
    expect(part?.range).toEqual({ offset: 1, length: 2 });
    await wrapped.copy("a", "b");
    expect(inner.keys()).toEqual(["a", "b"]);
  });

  it("un borrado que falla una vez se reintenta y termina bien, sin apuntar nada", async () => {
    const { storage, inner } = flaky({ times: 1 });
    await inner.put("a", bytes, meta);
    const pending = memoryPending();
    await withDeleteRetry(storage, { pending, ...noWait }).delete("a");
    expect(inner.keys()).toEqual([]);
    expect(pending.keys).toEqual([]);
  });

  it("espera un poco más entre un intento y el siguiente", async () => {
    const { storage } = flaky({ times: 2 });
    const waits: number[] = [];
    const sleep = (ms: number) => {
      waits.push(ms);
      return Promise.resolve();
    };
    await withDeleteRetry(storage, { sleep }).delete("a");
    expect(waits).toEqual([200, 400]);
  });

  it("lo intenta 3 veces y, si sigue fallando, apunta la clave y no lanza", async () => {
    const { storage, calls } = flaky({ times: 99 });
    const pending = memoryPending();
    await withDeleteRetry(storage, { pending, ...noWait }).delete("a");
    expect(calls()).toBe(3);
    expect(pending.keys).toEqual(["a"]);
  });

  it("si ni siquiera se puede apuntar, el error sale", async () => {
    const { storage } = flaky({ times: 99 });
    const pending = { ...memoryPending(), add: () => Promise.reject(new Error("sin base")) };
    await expect(withDeleteRetry(storage, { pending, ...noWait }).delete("a")).rejects.toThrow(
      "R2 caído",
    );
  });

  it("sin dónde apuntar, tras los 3 intentos el error sale", async () => {
    const { storage, calls } = flaky({ times: 99 });
    await expect(withDeleteRetry(storage, noWait).delete("a")).rejects.toThrow("R2 caído");
    expect(calls()).toBe(3);
  });

  it("al principio de cada borrado barre lo apuntado y quita de la lista lo que borra", async () => {
    const { storage, inner } = flaky({ keys: new Set() });
    await inner.put("vieja-1", bytes, meta);
    await inner.put("vieja-2", bytes, meta);
    await inner.put("nueva", bytes, meta);
    const pending = memoryPending();
    await pending.add("vieja-1");
    await pending.add("vieja-2");
    await withDeleteRetry(storage, { pending, ...noWait }).delete("nueva");
    expect(inner.keys()).toEqual([]);
    expect(pending.keys).toEqual([]);
  });

  it("lo que sigue sin poder borrarse se queda apuntado y no impide el borrado en curso", async () => {
    const { storage, inner } = flaky({ keys: new Set(["rota"]) });
    await inner.put("nueva", bytes, meta);
    const pending = memoryPending();
    await pending.add("rota");
    await withDeleteRetry(storage, { pending, ...noWait }).delete("nueva");
    expect(inner.keys()).toEqual([]);
    expect(pending.keys).toEqual(["rota"]);
  });

  it("el barrido no se come más de un lote por borrado", async () => {
    const { storage, inner } = flaky({ keys: new Set() });
    const pending = memoryPending();
    for (let i = 0; i < 25; i += 1) await pending.add(`k${String(i)}`);
    await withDeleteRetry(storage, { pending, sweepLimit: 10, ...noWait }).delete("x");
    expect(pending.keys).toHaveLength(15);
    expect(inner.keys()).toEqual([]);
  });

  it("si el barrido falla (la base no responde), el borrado sigue", async () => {
    const { storage, inner } = flaky({ keys: new Set() });
    await inner.put("a", bytes, meta);
    const pending = { ...memoryPending(), take: () => Promise.reject(new Error("sin base")) };
    await withDeleteRetry(storage, { pending, ...noWait }).delete("a");
    expect(inner.keys()).toEqual([]);
  });

  it("un borrado por prefijo que falla se reintenta y, si sigue fallando, apunta el prefijo y no lanza", async () => {
    const inner = new InMemoryFileStorage();
    let calls = 0;
    const storage: FileStorage = {
      put: (key, body, m) => inner.put(key, body, m),
      get: (key, range) => inner.get(key, range),
      copy: (from, to) => inner.copy(from, to),
      delete: (key) => inner.delete(key),
      deletePrefix: async (prefix) => {
        calls += 1;
        if (calls <= 1) throw new Error("R2 caído");
        await inner.deletePrefix(prefix);
      },
    };
    await inner.put("plans/p/1/a", bytes, meta);
    const pending = memoryPending();
    await withDeleteRetry(storage, { pending, ...noWait }).deletePrefix("plans/p/1/");
    expect(calls).toBe(2);
    expect(inner.keys()).toEqual([]);
    expect(pending.keys).toEqual([]);

    calls = -99;
    await inner.put("plans/p/2/a", bytes, meta);
    await withDeleteRetry(storage, { pending, ...noWait }).deletePrefix("plans/p/2/");
    expect(calls).toBe(-96);
    expect(pending.keys).toEqual(["plans/p/2/"]);
  });

  it("el barrido borra los prefijos apuntados como prefijos", async () => {
    const { storage, inner } = flaky({ keys: new Set() });
    await inner.put("plans/p/1/a", bytes, meta);
    await inner.put("plans/p/1/a-thumb", bytes, meta);
    await inner.put("suelta", bytes, meta);
    const pending = memoryPending();
    await pending.add("plans/p/1/");
    await withDeleteRetry(storage, { pending, ...noWait }).delete("suelta");
    expect(inner.keys()).toEqual([]);
    expect(pending.keys).toEqual([]);
  });

  it("sin dónde apuntar, un borrado por prefijo que sigue fallando lanza", async () => {
    const { storage } = flaky({ times: 0 });
    const failing: FileStorage = {
      ...storage,
      deletePrefix: () => Promise.reject(new Error("R2 caído")),
    };
    await expect(withDeleteRetry(failing, noWait).deletePrefix("plans/p/")).rejects.toThrow(
      "R2 caído",
    );
  });

  it("el resto de operaciones pasan tal cual", async () => {
    const { storage, inner } = flaky({ keys: new Set() });
    const wrapped = withDeleteRetry(storage, noWait);
    await wrapped.put("p/a", bytes, meta);
    expect((await wrapped.get("p/a"))?.size).toBe(1);
    await wrapped.deletePrefix("p/");
    expect(inner.keys()).toEqual([]);
  });
});
