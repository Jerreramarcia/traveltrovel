import { describe, expect, it } from "vitest";
import { InMemoryFileStorage } from "./in-memory-file-storage.js";
import { R2FileStorage, type R2BucketLike } from "./r2-file-storage.js";
import type { FileStorage } from "./file-storage.js";

const bytes = (...n: number[]) => new Uint8Array(n).buffer;

async function read(stream: ReadableStream): Promise<number[]> {
  return [...new Uint8Array(await new Response(stream).arrayBuffer())];
}

/** R2 falso con páginas pequeñas para probar la paginación. */
function fakeBucket(pageSize: number): R2BucketLike & { deleteCalls: string[][] } {
  const objects = new Map<string, { body: ArrayBuffer; contentType: string }>();
  const deleteCalls: string[][] = [];
  return {
    deleteCalls,
    async put(key, value, options) {
      const body = value instanceof ArrayBuffer ? value : await new Response(value).arrayBuffer();
      objects.set(key, { body, contentType: options.httpMetadata.contentType });
      return null;
    },
    get(key, options) {
      const o = objects.get(key);
      if (!o) return Promise.resolve(null);
      const r = options?.range;
      const offset = r?.offset ?? 0;
      const length = Math.min(r?.length ?? o.body.byteLength - offset, o.body.byteLength - offset);
      return Promise.resolve({
        body: new Response(o.body.slice(offset, offset + length)).body as ReadableStream,
        size: o.body.byteLength,
        httpMetadata: { contentType: o.contentType },
        ...(r ? { range: { offset, length } } : {}),
      });
    },
    delete(keys) {
      const list = Array.isArray(keys) ? keys : [keys];
      deleteCalls.push(list);
      for (const k of list) objects.delete(k);
      return Promise.resolve();
    },
    list({ prefix, cursor }) {
      const all = [...objects.keys()].filter((k) => k.startsWith(prefix ?? "")).sort();
      // El cursor es la última clave vista: sigue válido aunque se borre entre páginas.
      const rest = cursor ? all.filter((k) => k > cursor) : all;
      const page = rest.slice(0, pageSize);
      const result = { objects: page.map((key) => ({ key })) };
      return Promise.resolve(
        rest.length > pageSize
          ? { ...result, truncated: true, cursor: page[page.length - 1] }
          : { ...result, truncated: false },
      );
    },
  };
}

const implementations: [string, () => FileStorage & { keys(): string[] }][] = [
  ["InMemoryFileStorage", () => new InMemoryFileStorage()],
  [
    "R2FileStorage",
    () => {
      const bucket = fakeBucket(2);
      const storage = new R2FileStorage(bucket);
      return Object.assign(storage, {
        keys: () => [] as string[],
      });
    },
  ],
];

describe.each(implementations)("%s", (_name, make) => {
  it("guarda y devuelve el fichero", async () => {
    const s = make();
    await s.put("trips/a/x", bytes(1, 2, 3), { contentType: "image/png", size: 3 });
    const got = await s.get("trips/a/x");
    expect(got?.contentType).toBe("image/png");
    expect(got?.size).toBe(3);
    expect(await read((got as NonNullable<typeof got>).body)).toEqual([1, 2, 3]);
  });

  it("get con rango devuelve ese trozo, el tamaño total y el rango servido", async () => {
    const s = make();
    await s.put("k", bytes(0, 1, 2, 3, 4, 5, 6, 7), { contentType: "video/mp4", size: 8 });
    const got = await s.get("k", { offset: 2, length: 3 });
    expect(got?.size).toBe(8);
    expect(got?.range).toEqual({ offset: 2, length: 3 });
    expect(await read((got as NonNullable<typeof got>).body)).toEqual([2, 3, 4]);
    const tail = await s.get("k", { offset: 6 });
    expect(tail?.range).toEqual({ offset: 6, length: 2 });
    expect(await read((tail as NonNullable<typeof tail>).body)).toEqual([6, 7]);
    expect((await s.get("k"))?.range).toBeUndefined();
  });

  it("copy deja el mismo contenido y tipo en la clave nueva", async () => {
    const s = make();
    await s.put("a", bytes(9, 8, 7), { contentType: "video/mp4", size: 3 });
    await s.copy("a", "b");
    const got = await s.get("b");
    expect(got?.contentType).toBe("video/mp4");
    expect(await read((got as NonNullable<typeof got>).body)).toEqual([9, 8, 7]);
    expect(await s.get("a")).not.toBeNull();
  });

  it("copy de una clave que no existe falla", async () => {
    await expect(make().copy("nada", "b")).rejects.toThrow();
  });

  it("get de una clave que no existe da null", async () => {
    expect(await make().get("nada")).toBeNull();
  });

  it("delete quita solo esa clave", async () => {
    const s = make();
    await s.put("k1", bytes(1), { contentType: "image/png", size: 1 });
    await s.put("k2", bytes(2), { contentType: "image/png", size: 1 });
    await s.delete("k1");
    expect(await s.get("k1")).toBeNull();
    expect(await s.get("k2")).not.toBeNull();
  });

  it("deletePrefix borra el prefijo y no los vecinos", async () => {
    const s = make();
    for (const k of ["trips/a/x", "trips/a/b/y", "trips/a/c", "trips/ab/z"]) {
      await s.put(k, bytes(1), { contentType: "image/png", size: 1 });
    }
    await s.deletePrefix("trips/a/");
    expect(await s.get("trips/a/x")).toBeNull();
    expect(await s.get("trips/a/b/y")).toBeNull();
    expect(await s.get("trips/a/c")).toBeNull();
    expect(await s.get("trips/ab/z")).not.toBeNull();
  });
});

describe("InMemoryFileStorage", () => {
  it("keys() lista las claves guardadas", async () => {
    const s = new InMemoryFileStorage();
    await s.put("b", bytes(1), { contentType: "image/png", size: 1 });
    await s.put("a", bytes(1), { contentType: "image/png", size: 1 });
    expect(s.keys()).toEqual(["a", "b"]);
  });
});

describe("R2FileStorage.deletePrefix", () => {
  it("lista por páginas y borra en lote", async () => {
    const bucket = fakeBucket(2);
    const s = new R2FileStorage(bucket);
    for (const k of ["p/1", "p/2", "p/3", "p/4", "p/5"]) {
      await s.put(k, bytes(1), { contentType: "image/png", size: 1 });
    }
    await s.deletePrefix("p/");
    expect(bucket.deleteCalls.flat().sort()).toEqual(["p/1", "p/2", "p/3", "p/4", "p/5"]);
    expect(bucket.deleteCalls.length).toBe(3);
    expect(await s.get("p/3")).toBeNull();
  });
});
