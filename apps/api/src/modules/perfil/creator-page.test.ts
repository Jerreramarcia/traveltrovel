import type { PlanSummary, PublicListSummary } from "@app/contracts";
import { describe, expect, it } from "vitest";
import { InMemoryProfileRepository } from "./infrastructure/in-memory-profile-repository.js";
import { ensureProfile } from "./application/ensure-profile.js";
import {
  getCreatorPage,
  type CreatorPageDeps,
  type CreatorStatsResult,
} from "./application/creator-page.js";

const NOW = new Date("2026-12-30T10:00:00Z");
const LIST_ID = "50000000-0000-4000-8000-000000000001";

const card = (id: string, authorId: string): PlanSummary => ({
  id,
  title: "Lisboa en 3 días",
  city: "Lisboa",
  country: "PT",
  days: 3,
  stops: 5,
  categories: ["cultura"],
  author: { kind: "profile", name: "Zoe", profileLink: { username: null, profileId: authorId } },
  uses: 4,
  cover: null,
  featured: false,
  verified: false,
  rating: { average: null, count: 0 },
});

const noPlans: CreatorStatsResult = {
  plans: [],
  counters: { plans: 0, travelers: 0 },
  places: { countries: 0, cities: 0 },
  verifiedTrips: null,
};

async function setup() {
  const repo = new InMemoryProfileRepository();
  const zoe = await ensureProfile({ repo, now: () => NOW }, "auth-zoe", { name: "zoe Ruiz" });
  const leo = await ensureProfile({ repo, now: () => NOW }, "auth-leo", { name: "Leo" });
  await repo.update(zoe.id, { bio: "Viajo despacio", city: "Sevilla", username: "zoe" }, NOW);
  const stats = new Map<string, CreatorStatsResult>();
  const hidden = new Map<string, string[]>();
  const lists: PublicListSummary[] = [{ id: LIST_ID, name: "Lisboa", cover: null, itemCount: 2 }];
  const listCalls: string[] = [];
  const deps: CreatorPageDeps = {
    repo,
    stats: { of: (id) => Promise.resolve(stats.get(id) ?? noPlans) },
    rating: {
      of: (id) =>
        Promise.resolve(id === zoe.id ? { average: 4.25, count: 4 } : { average: null, count: 0 }),
    },
    lists: {
      of: (id) => {
        listCalls.push(id);
        return Promise.resolve(id === zoe.id ? lists : []);
      },
    },
    hidden: { of: (viewer) => Promise.resolve(hidden.get(viewer) ?? []) },
  };
  const withOnePlan = () =>
    stats.set(zoe.id, {
      plans: [card("30000000-0000-4000-8000-000000000001", zoe.id)],
      counters: { plans: 1, travelers: 4 },
      places: { countries: 1, cities: 1 },
      verifiedTrips: 1,
    });
  const setPublic = async (id: string, publicProfile: boolean) => {
    const found = await repo.findById(id);
    if (!found) throw new Error("falta el perfil");
    await repo.update(
      id,
      {
        preferences: {
          ...found.preferences,
          privacy: { ...found.preferences.privacy, publicProfile },
        },
      },
      NOW,
    );
  };
  return { deps, repo, zoe, leo, hidden, listCalls, withOnePlan, setPublic };
}

describe("getCreatorPage", () => {
  it("sin «Perfil público» y con un plan: la página por id sin @usuario, ciudad, bio ni listas; por @usuario, nada", async () => {
    const { deps, zoe, listCalls, withOnePlan } = await setup();
    withOnePlan();
    const page = await getCreatorPage(deps, { profileId: zoe.id }, null);
    expect(page).toEqual({
      profileId: zoe.id,
      name: "zoe Ruiz",
      initial: "Z",
      username: null,
      city: null,
      bio: null,
      counters: { plans: 1, travelers: 4 },
      rating: { average: 4.25, count: 4 },
      verifiedTrips: 1,
      places: { countries: 1, cities: 1 },
      plans: [card("30000000-0000-4000-8000-000000000001", zoe.id)],
      lists: [],
      hiddenByMe: false,
    });
    // Ni se piden sus listas: no hay dónde enseñarlas.
    expect(listCalls).toEqual([]);
    expect(await getCreatorPage(deps, { username: "zoe" }, null)).toBeNull();
  });

  it("al encender «Perfil público» salen el @usuario, la ciudad, la bio y sus listas públicas, por las dos rutas", async () => {
    const { deps, zoe, withOnePlan, setPublic } = await setup();
    withOnePlan();
    await setPublic(zoe.id, true);
    for (const key of [{ profileId: zoe.id }, { username: "zoe" }]) {
      const page = await getCreatorPage(deps, key, null);
      expect(page).toMatchObject({
        username: "zoe",
        city: "Sevilla",
        bio: "Viajo despacio",
        lists: [{ id: LIST_ID, name: "Lisboa", cover: null, itemCount: 2 }],
      });
    }
  });

  it("sin planes y sin «Perfil público», no hay página; con él, sí, aunque no tenga planes", async () => {
    const { deps, leo, setPublic } = await setup();
    expect(await getCreatorPage(deps, { profileId: leo.id }, null)).toBeNull();
    expect(await getCreatorPage(deps, { username: "leo" }, null)).toBeNull();
    await setPublic(leo.id, true);
    const page = await getCreatorPage(deps, { profileId: leo.id }, null);
    expect(page).toMatchObject({ username: "leo", counters: { plans: 0, travelers: 0 } });
    expect(page?.rating).toEqual({ average: null, count: 0 });
    expect(await getCreatorPage(deps, { username: "leo" }, null)).not.toBeNull();
  });

  it("una cuenta borrada o que no existe no tiene página", async () => {
    const { deps, repo, zoe, withOnePlan, setPublic } = await setup();
    withOnePlan();
    await setPublic(zoe.id, true);
    repo.markDeleted(zoe.id, NOW);
    expect(await getCreatorPage(deps, { profileId: zoe.id }, null)).toBeNull();
    expect(await getCreatorPage(deps, { username: "zoe" }, null)).toBeNull();
    expect(
      await getCreatorPage(deps, { profileId: "10000000-0000-4000-8000-0000000000ff" }, null),
    ).toBeNull();
  });

  it("hiddenByMe: true solo para quien lo ocultó; sin sesión, false", async () => {
    const { deps, zoe, leo, hidden, withOnePlan } = await setup();
    withOnePlan();
    hidden.set(leo.id, [zoe.id]);
    expect((await getCreatorPage(deps, { profileId: zoe.id }, leo.id))?.hiddenByMe).toBe(true);
    expect((await getCreatorPage(deps, { profileId: zoe.id }, zoe.id))?.hiddenByMe).toBe(false);
    expect((await getCreatorPage(deps, { profileId: zoe.id }, null))?.hiddenByMe).toBe(false);
  });
});
