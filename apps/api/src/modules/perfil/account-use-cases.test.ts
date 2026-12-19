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
});
