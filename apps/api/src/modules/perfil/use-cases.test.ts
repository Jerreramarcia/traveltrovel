import { describe, expect, it } from "vitest";
import { InMemoryProfileRepository } from "./infrastructure/in-memory-profile-repository.js";
import { createProfileIdResolver, ensureProfile } from "./application/ensure-profile.js";
import { updateProfile } from "./application/profile-use-cases.js";
import { createEventBus } from "../../platform/events.js";

const NOW = new Date("2026-12-19T10:00:00Z");

describe("ensureProfile", () => {
  it("creates the profile once and returns it again afterwards", async () => {
    const repo = new InMemoryProfileRepository();
    const first = await ensureProfile({ repo, now: () => NOW }, "auth-1", { name: "Ana" });
    const second = await ensureProfile({ repo, now: () => NOW }, "auth-1", { name: "Otra" });
    expect(second).toEqual(first);
    expect(first).toMatchObject({ authId: "auth-1", name: "Ana", username: "ana", createdAt: NOW });
    expect(first.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7/);
  });

  it("leaves one profile out of concurrent calls for the same authId", async () => {
    const repo = new InMemoryProfileRepository();
    const profiles = await Promise.all(
      Array.from({ length: 8 }, () => ensureProfile({ repo }, "auth-1", { name: "Ana" })),
    );
    expect(new Set(profiles.map((p) => p.id)).size).toBe(1);
  });

  it("gives different usernames to concurrent calls with the same name", async () => {
    const repo = new InMemoryProfileRepository();
    const profiles = await Promise.all(
      ["a", "b", "c"].map((authId) => ensureProfile({ repo }, authId, { name: "Ana Ruiz" })),
    );
    expect(profiles.map((p) => p.username).sort()).toEqual(["ana.ruiz", "ana.ruiz2", "ana.ruiz3"]);
  });

  it("retries with another username when someone takes it between the check and the insert", async () => {
    const repo = new InMemoryProfileRepository();
    await ensureProfile({ repo }, "other", { name: "Ana" });
    // El primer `findByUsername` ve el usuario libre aunque ya no lo esté: simula la carrera.
    const real = repo.findByUsername.bind(repo);
    let stale = true;
    repo.findByUsername = (u) => {
      if (stale) {
        stale = false;
        return Promise.resolve(null);
      }
      return real(u);
    };
    const profile = await ensureProfile({ repo }, "auth-1", { name: "Ana" });
    expect(profile.username).toBe("ana2");
  });

  it("returns a deleted profile instead of creating another", async () => {
    const repo = new InMemoryProfileRepository();
    const first = await ensureProfile({ repo }, "auth-1", { name: "Ana" });
    repo.markDeleted(first.id, NOW);
    const again = await ensureProfile({ repo }, "auth-1", { name: "Ana" });
    expect(again.id).toBe(first.id);
    expect(again.deletedAt).toEqual(NOW);
  });

  it("uses a placeholder name when the hint is blank", async () => {
    const repo = new InMemoryProfileRepository();
    const profile = await ensureProfile({ repo }, "auth-1", { name: "   " });
    expect(profile).toMatchObject({ name: "Viajero", username: "viajero" });
  });

  it("the resolver returns the profile id", async () => {
    const repo = new InMemoryProfileRepository();
    const resolve = createProfileIdResolver({ repo });
    const id = await resolve("auth-1", { name: "Ana" });
    expect(id).toBe((await repo.findByAuthId("auth-1"))?.id);
  });
});

describe("updateProfile y «Perfil público» (fase 6b)", () => {
  async function setup() {
    const repo = new InMemoryProfileRepository();
    const events = createEventBus();
    const seen: unknown[] = [];
    events.subscribe("perfil.PublicProfileTurnedOff", (e) => {
      seen.push(e);
      return Promise.resolve();
    });
    const profile = await ensureProfile({ repo, now: () => NOW }, "auth-1", { name: "Ana" });
    const deps = { repo, events, now: () => NOW };
    const privacy = (publicProfile: boolean) => ({ preferences: { privacy: { publicProfile } } });
    return { deps, profile, seen, privacy };
  }

  it("apagarlo cuando estaba encendido publica perfil.PublicProfileTurnedOff", async () => {
    const { deps, profile, seen, privacy } = await setup();
    const on = await updateProfile(deps, profile, privacy(true));
    if (!on.ok) throw new Error("no se encendió");
    expect(seen).toEqual([]);
    await updateProfile(deps, on.value, privacy(false));
    expect(seen).toEqual([
      { type: "perfil.PublicProfileTurnedOff", occurredAt: NOW, profileId: profile.id },
    ]);
  });

  it("dejarlo apagado, o cambiar otra cosa con él encendido, no publica nada", async () => {
    const { deps, profile, seen, privacy } = await setup();
    await updateProfile(deps, profile, privacy(false));
    const on = await updateProfile(deps, profile, privacy(true));
    if (!on.ok) throw new Error("no se encendió");
    await updateProfile(deps, on.value, { bio: "Hola" });
    expect(seen).toEqual([]);
  });
});
