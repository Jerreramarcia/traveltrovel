import { describe, expect, it } from "vitest";
import { ANA, BEA } from "../testing/draft-setup.js";
import { FakeMedia } from "../testing/fakes.js";
import { buildPlan } from "../testing/fixtures.js";
import { InMemoryPlanRepository } from "./in-memory-plan-repository.js";
import { InMemorySearchIndex } from "./in-memory-search-index.js";
import { createDataExportRegistry } from "../../../platform/data-export.js";
import { createEventBus } from "../../../platform/events.js";
import {
  deleteAccountPlans,
  registerPlanesAccount,
  type TripDeletedEvent,
} from "../application/cleanup.js";
import { reindexPlan } from "../application/reindex.js";

async function setup() {
  const plans = new InMemoryPlanRepository();
  const search = new InMemorySearchIndex();
  const media = new FakeMedia();
  const reported: unknown[] = [];
  const anonymized: string[][] = [];
  const mine = [1, 2].map((n) =>
    buildPlan({
      title: `Plan ${String(n)}`,
      city: "Lisboa",
      authorKind: "profile",
      authorProfileId: ANA,
    }),
  );
  const other = buildPlan({
    title: "De Bea",
    city: "Roma",
    authorKind: "profile",
    authorProfileId: BEA,
  });
  for (const p of [...mine, other]) {
    await plans.insert(p.plan, p.versions);
    await reindexPlan({ plans, search }, p.plan.id);
  }
  await plans.addReviewer(ANA);
  const deps = {
    plans,
    search,
    media,
    errorReporter: { capture: (e: unknown) => void reported.push(e) },
    tripAuthors: {
      anonymizePlanAuthor: (ids: string[]) => {
        anonymized.push(ids);
        return Promise.resolve();
      },
    },
  };
  return { deps, plans, search, media, reported, anonymized, mine, other };
}

describe("deleteAccountPlans", () => {
  it("borra planes, búsqueda, ficheros y revisor, anonimiza los viajes y deja los planes de otros", async () => {
    const { deps, plans, search, media, mine, other, anonymized } = await setup();
    await deleteAccountPlans(deps, ANA);
    for (const p of mine) expect(await plans.findById(p.plan.id)).toBeNull();
    expect(media.deletedPlans.sort()).toEqual(mine.map((p) => p.plan.id).sort());
    expect(anonymized).toEqual([mine.map((p) => p.plan.id)]);
    expect((await search.search({ limit: 10 })).ids).toEqual([other.plan.id]);
    expect(await plans.isReviewer(ANA)).toBe(false);
    expect(await plans.findById(other.plan.id)).not.toBeNull();
  });

  it("si falla el borrado de ficheros de un plan, sigue con los demás y lo avisa", async () => {
    const { deps, plans, search, media, mine, reported } = await setup();
    const first = mine[0]?.plan.id as string;
    const original = media.deletePlan.bind(media);
    media.deletePlan = (planId) =>
      planId === first ? Promise.reject(new Error("R2 caído")) : original(planId);
    await deleteAccountPlans(deps, ANA);
    // Ni uno ni otro quedan publicados ni buscables; los ficheros sueltos se avisan.
    for (const p of mine) expect(await plans.findById(p.plan.id)).toBeNull();
    expect((await search.search({ limit: 10 })).ids).not.toContain(first);
    expect(media.deletedPlans).toEqual([mine[1]?.plan.id]);
    expect(reported).toHaveLength(1);
    expect(await plans.isReviewer(ANA)).toBe(false);
  });

  it("si falla un plan entero, los demás se borran igualmente", async () => {
    const { deps, plans, mine, reported } = await setup();
    const first = mine[0]?.plan.id as string;
    const original = plans.deletePlan.bind(plans);
    plans.deletePlan = (id) => (id === first ? Promise.reject(new Error("base")) : original(id));
    await deleteAccountPlans(deps, ANA);
    expect(await plans.findById(mine[1]?.plan.id as string)).toBeNull();
    expect(reported).toHaveLength(1);
  });
});

describe("viajes.TripDeleted", () => {
  it("borra los usos de ese viaje sin bajar uses, y un fallo no rompe el borrado", async () => {
    const { deps, plans, other } = await setup();
    const events = createEventBus();
    const errors: string[] = [];
    registerPlanesAccount({
      ...deps,
      events,
      dataExport: createDataExportRegistry(),
      logger: { error: (message: string) => void errors.push(message) },
    });
    const trip = "c1000000-0000-4000-8000-000000000001";
    const deleted: TripDeletedEvent = {
      type: "viajes.TripDeleted",
      tripId: trip,
      occurredAt: new Date(),
    };
    await plans.recordUse(other.plan.id, trip);
    await events.publish(deleted);
    expect((await plans.findById(other.plan.id))?.uses).toBe(1);
    expect(await plans.recordUse(other.plan.id, trip)).toBe(true);

    plans.deleteTripUses = () => Promise.reject(new Error("base caída"));
    await events.publish(deleted);
    expect(errors).toEqual(["planes: viajes.TripDeleted handler failed"]);
  });
});
