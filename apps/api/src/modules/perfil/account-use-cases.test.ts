import { err, ok } from "@app/shared";
import { describe, expect, it } from "vitest";
import { createDataExportRegistry } from "../../platform/data-export.js";
import { createEventBus } from "../../platform/events.js";
import { deleteAccount } from "./application/delete-account.js";
import { exportData, registerProfileExport } from "./application/export-data.js";
import { defaultPreferences } from "./domain/profile.js";
import { InMemoryProfileRepository } from "./infrastructure/in-memory-profile-repository.js";

const NOW = new Date("2026-12-19T10:00:00.000Z");
const ID = "00000000-0000-7000-8000-000000000001";

async function setup() {
  const repo = new InMemoryProfileRepository();
  await repo.insertIfAbsent({
    id: ID,
    authId: "auth-1",
    name: "Ana",
    username: "ana",
    preferences: defaultPreferences(),
    createdAt: NOW,
  });
  const registry = createDataExportRegistry();
  registerProfileExport(registry, { repo });
  registry.register("legal", () =>
    Promise.resolve({
      acceptances: [
        { document: "terminos-uso", version: "2026-12-19", acceptedAt: NOW.toISOString() },
      ],
    }),
  );
  return { repo, registry };
}

describe("exportData", () => {
  it("assembles the sections into the DataExport shape", async () => {
    const { registry } = await setup();
    const result = await exportData(
      {
        registry,
        getAccount: () =>
          Promise.resolve(ok({ email: "ana@example.test", loginMethods: ["password" as const] })),
        now: () => NOW,
      },
      { profileId: ID, authId: "auth-1" },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.profile).toMatchObject({
      id: ID,
      username: "ana",
      name: "Ana",
      email: "ana@example.test",
    });
    expect(result.value).toEqual({
      generatedAt: NOW.toISOString(),
      profile: result.value.profile,
      preferences: defaultPreferences(),
      acceptances: [
        { document: "terminos-uso", version: "2026-12-19", acceptedAt: NOW.toISOString() },
      ],
      account: { email: "ana@example.test", loginMethods: ["password"] },
    });
    expect(Object.keys(result.value).sort()).toEqual(
      ["account", "acceptances", "generatedAt", "preferences", "profile"].sort(),
    );
  });

  it("includes what the person saved (plans, places and lists) when guardados registers it", async () => {
    const { registry } = await setup();
    const guardados = {
      plans: ["00000000-0000-7000-8000-0000000000a1"],
      places: [{ id: "00000000-0000-7000-8000-0000000000b1", name: "Alfama" }],
      lists: [{ name: "Lisboa", visibility: "private", items: [] }],
    };
    registry.register("guardados", () => Promise.resolve(guardados));
    const result = await exportData(
      {
        registry,
        getAccount: () =>
          Promise.resolve(ok({ email: "ana@example.test", loginMethods: ["password" as const] })),
        now: () => NOW,
      },
      { profileId: ID, authId: "auth-1" },
    );
    expect(result.ok && result.value.guardados).toEqual(guardados);
  });

  it("includes my reviews, my reports and the creators I hid when comunidad registers it", async () => {
    const { registry } = await setup();
    const comunidad = {
      reviews: [{ id: "00000000-0000-7000-8000-0000000000c1", stars: 4 }],
      reports: [{ targetType: "plan", reason: "spam" }],
      hiddenCreators: [{ profileId: "00000000-0000-7000-8000-0000000000d1" }],
      stopNotices: [{ kind: "closed", text: null }],
    };
    registry.register("comunidad", () => Promise.resolve(comunidad));
    const result = await exportData(
      {
        registry,
        getAccount: () =>
          Promise.resolve(ok({ email: "ana@example.test", loginMethods: ["password" as const] })),
        now: () => NOW,
      },
      { profileId: ID, authId: "auth-1" },
    );
    expect(result.ok && result.value.comunidad).toEqual(comunidad);
  });

  it("fails with the provider error and does not export when the account cannot be read", async () => {
    const { registry } = await setup();
    const result = await exportData(
      {
        registry,
        getAccount: () =>
          Promise.resolve(err({ code: "AUTH_PROVIDER_UNAVAILABLE" as const, message: "x" })),
      },
      { profileId: ID, authId: "auth-1" },
    );
    expect(result).toEqual({
      ok: false,
      error: { code: "AUTH_PROVIDER_UNAVAILABLE", message: "x" },
    });
  });
});

describe("deleteAccount", () => {
  const input = { profileId: ID, authId: "auth-1" };

  it("rejects any confirmation other than ELIMINAR without touching anything", async () => {
    const { repo } = await setup();
    let called = false;
    const result = await deleteAccount(
      {
        repo,
        events: createEventBus(),
        deleteIdentity: () => {
          called = true;
          return Promise.resolve(ok(undefined));
        },
      },
      { ...input, confirmation: "eliminar" },
    );
    expect(result).toEqual({ ok: false, error: { kind: "invalid_confirmation" } });
    expect(called).toBe(false);
    expect((await repo.findByAuthId("auth-1"))?.deletedAt).toBeNull();
  });

  it("leaves the profile intact when the identity cannot be deleted", async () => {
    const { repo } = await setup();
    const events = createEventBus();
    const published: string[] = [];
    events.subscribe("identidad.AccountDeleted", () => {
      published.push("x");
      return Promise.resolve();
    });
    const failure = { code: "AUTH_PROVIDER_UNAVAILABLE" as const, message: "x" };
    const result = await deleteAccount(
      { repo, events, deleteIdentity: () => Promise.resolve(err(failure)) },
      { ...input, confirmation: "ELIMINAR" },
    );
    expect(result).toEqual({ ok: false, error: { kind: "identity", error: failure } });
    expect((await repo.findByAuthId("auth-1"))?.deletedAt).toBeNull();
    expect(published).toEqual([]);
  });

  it("deletes the identity, anonymizes the profile and publishes AccountDeleted", async () => {
    const { repo } = await setup();
    const events = createEventBus();
    const seen: unknown[] = [];
    events.subscribe("identidad.AccountDeleted", (e) => {
      seen.push(e);
      return Promise.resolve();
    });
    const order: string[] = [];
    const result = await deleteAccount(
      {
        repo,
        events,
        now: () => NOW,
        deleteIdentity: (authId) => {
          order.push(`identity:${authId}`);
          return Promise.resolve(ok(undefined));
        },
      },
      { ...input, confirmation: "ELIMINAR" },
    );
    expect(result.ok).toBe(true);
    expect(order).toEqual(["identity:auth-1"]);
    expect(await repo.findByAuthId("auth-1")).toMatchObject({
      name: "Usuario eliminado",
      username: `eliminado-${ID}`,
      deletedAt: NOW,
    });
    expect(seen).toEqual([
      { type: "identidad.AccountDeleted", occurredAt: NOW, authId: "auth-1", profileId: ID },
    ]);
  });

  /** Repositorio cuyo `anonymize` falla las primeras `failures` veces. */
  function flaky(repo: InMemoryProfileRepository, failures: number) {
    let calls = 0;
    const original = repo.anonymize.bind(repo);
    repo.anonymize = (id, now) => {
      calls += 1;
      if (calls <= failures) return Promise.reject(new TypeError("secret detail ana@example.test"));
      return original(id, now);
    };
    return { calls: () => calls };
  }

  it("retries once when anonymize fails once, then anonymizes and publishes", async () => {
    const { repo } = await setup();
    const probe = flaky(repo, 1);
    const events = createEventBus();
    const seen: unknown[] = [];
    events.subscribe("identidad.AccountDeleted", (e) => {
      seen.push(e);
      return Promise.resolve();
    });
    const result = await deleteAccount(
      { repo, events, now: () => NOW, deleteIdentity: () => Promise.resolve(ok(undefined)) },
      { ...input, confirmation: "ELIMINAR" },
    );
    expect(result.ok).toBe(true);
    expect(probe.calls()).toBe(2);
    expect((await repo.findByAuthId("auth-1"))?.deletedAt).toEqual(NOW);
    expect(seen).toHaveLength(1);
  });

  it("logs a fixed marker without personal data, publishes nothing and throws when anonymize fails twice", async () => {
    const { repo } = await setup();
    const probe = flaky(repo, 2);
    const events = createEventBus();
    const seen: unknown[] = [];
    events.subscribe("identidad.AccountDeleted", (e) => {
      seen.push(e);
      return Promise.resolve();
    });
    const logged: { message: string; fields: unknown }[] = [];
    await expect(
      deleteAccount(
        {
          repo,
          events,
          logger: { error: (message, fields) => void logged.push({ message, fields }) },
          deleteIdentity: () => Promise.resolve(ok(undefined)),
        },
        { ...input, confirmation: "ELIMINAR" },
      ),
    ).rejects.toThrow(TypeError);
    expect(probe.calls()).toBe(2);
    expect(logged).toEqual([
      {
        message: "account deletion: identity deleted, anonymize pending",
        fields: { profileId: ID, name: "TypeError" },
      },
    ]);
    expect(JSON.stringify(logged)).not.toMatch(/ana|secret|auth-1/);
    expect(seen).toEqual([]);
    expect((await repo.findByAuthId("auth-1"))?.deletedAt).toBeNull();
  });

  it("still succeeds when a subscriber fails, and logs the profile id without personal data", async () => {
    const { repo } = await setup();
    const events = createEventBus();
    events.subscribe("identidad.AccountDeleted", () =>
      Promise.reject(new TypeError("secret detail ana@example.test")),
    );
    const logged: { message: string; fields: unknown }[] = [];
    const result = await deleteAccount(
      {
        repo,
        events,
        now: () => NOW,
        logger: { error: (message, fields) => void logged.push({ message, fields }) },
        deleteIdentity: () => Promise.resolve(ok(undefined)),
      },
      { ...input, confirmation: "ELIMINAR" },
    );
    expect(result.ok).toBe(true);
    expect((await repo.findByAuthId("auth-1"))?.deletedAt).toEqual(NOW);
    expect(logged).toEqual([
      {
        message: "AccountDeleted subscriber failed",
        fields: { profileId: ID, name: "TypeError" },
      },
    ]);
    expect(JSON.stringify(logged)).not.toMatch(/ana|secret|auth-1/);
  });
});
