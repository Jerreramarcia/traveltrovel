import type { DomainEvent } from "@app/shared";
import { describe, expect, it } from "vitest";
import { ANA, BEA } from "../testing/draft-setup.js";
import { REVIEWER, resubmit, setupReview, TOM, TRIP } from "../testing/review-setup.js";
import { FakeMedia } from "../testing/fakes.js";
import { buildPlan } from "../testing/fixtures.js";
import { InMemoryPlanRepository } from "./in-memory-plan-repository.js";
import { InMemorySearchIndex } from "./in-memory-search-index.js";
import { createDataExportRegistry } from "../../../platform/data-export.js";
import { createEventBus } from "../../../platform/events.js";
import {
  deleteAccountPlans,
  registerPlanesAccount,
  registerPlanesAccountMedia,
  removeAccountMedia,
  type TripDeletedEvent,
} from "../application/cleanup.js";
import {
  createDraft,
  getDraft,
  saveDraft,
  startNewVersion,
} from "../application/draft-use-cases.js";
import { reindexPlan } from "../application/reindex.js";
import { approve } from "../application/review-use-cases.js";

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
  const published: DomainEvent[] = [];
  const deps = {
    plans,
    search,
    media,
    events: {
      publish: (e: DomainEvent) => {
        published.push(e);
        return Promise.resolve();
      },
    },
    errorReporter: { capture: (e: unknown) => void reported.push(e) },
    tripAuthors: {
      anonymizePlanAuthor: (ids: string[]) => {
        anonymized.push(ids);
        return Promise.resolve();
      },
    },
  };
  return { deps, plans, search, media, reported, anonymized, mine, other, published };
}

const deletedPlans = (events: DomainEvent[]) =>
  events.flatMap((e) =>
    e.type === "planes.PlanDeleted" ? [(e as DomainEvent & { planId: string }).planId] : [],
  );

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

  it("anuncia cada plan borrado con planes.PlanDeleted (comunidad borra sus reseñas)", async () => {
    const { deps, mine, published } = await setup();
    await deleteAccountPlans(deps, ANA);
    expect(deletedPlans(published).sort()).toEqual(mine.map((p) => p.plan.id).sort());
  });

  it("si falla el borrado de ficheros de un plan, sigue con los demás y lo avisa", async () => {
    const { deps, plans, search, media, mine, reported, published } = await setup();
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
    // Sus filas ya no están: se anuncia igual, para que `comunidad` borre sus reseñas.
    expect(deletedPlans(published).sort()).toEqual(mine.map((p) => p.plan.id).sort());
  });

  it("si falla un plan entero, los demás se borran igualmente", async () => {
    const { deps, plans, mine, reported, published } = await setup();
    const first = mine[0]?.plan.id as string;
    const original = plans.deletePlan.bind(plans);
    plans.deletePlan = (id) => (id === first ? Promise.reject(new Error("base")) : original(id));
    await deleteAccountPlans(deps, ANA);
    expect(await plans.findById(mine[1]?.plan.id as string)).toBeNull();
    expect(reported).toHaveLength(1);
    // El que no se borró no se anuncia.
    expect(deletedPlans(published)).toEqual([mine[1]?.plan.id]);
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

describe("fotos de una cuenta borrada en planes de otros", () => {
  const PHOTO = "00000000-0000-7000-8d05-d0000000bb01";

  /** Plan de Ana publicado con una foto del viaje que subió Tom, y una versión 2 en curso con ella. */
  async function anaPlanWithTomPhoto() {
    const base = setupReview();
    const { deps, media } = base;
    media.addTrip(PHOTO);
    const created = await createDraft(deps, ANA, TRIP);
    const stopId = created.itinerary[0]?.stops[0]?.id as string;
    await saveDraft(deps, ANA, created.planId, {
      ...(await getDraft(deps, ANA, created.planId)),
      selection: [
        { stopId, source: { kind: "trip", mediaId: PHOTO }, position: 0, people: "none" },
      ],
    });
    await resubmit(deps, ANA, created.planId);
    await approve(deps, REVIEWER, created.planId);
    await startNewVersion(deps, ANA, created.planId);
    expect(media.rows.filter((r) => r.sourceMediaId === PHOTO)).toHaveLength(2);
    const uploaded = {
      idsOf: (profileId: string) =>
        Promise.resolve(profileId === TOM || profileId === ANA ? [PHOTO] : []),
    };
    return { ...base, planId: created.planId, uploaded };
  }

  const removedEvents = (events: DomainEvent[]) =>
    events.filter((e) => e.type === "planes.MediaRemovedAccountDeleted");

  it("se quitan de la versión publicada y de la en curso, el plan sigue publicado y su autora recibe el aviso", async () => {
    const { deps, media, plans, published, planId, uploaded } = await anaPlanWithTomPhoto();
    await removeAccountMedia({ ...deps, uploaded }, TOM);
    expect(media.rows.filter((r) => r.sourceMediaId === PHOTO)).toEqual([]);
    expect(await plans.findById(planId)).toMatchObject({ status: "published" });
    expect(removedEvents(published)).toEqual([
      expect.objectContaining({
        type: "planes.MediaRemovedAccountDeleted",
        planId,
        planTitle: "Lisboa con amigos",
        authorProfileId: ANA,
        removed: 1,
      }),
    ]);
  });

  it("en los planes de la propia cuenta no se avisa: se borran después", async () => {
    const { deps, published, uploaded } = await anaPlanWithTomPhoto();
    await removeAccountMedia({ ...deps, uploaded }, ANA);
    expect(removedEvents(published)).toEqual([]);
  });

  it("sin fotos subidas no toca nada ni avisa", async () => {
    const { deps, media, published } = await anaPlanWithTomPhoto();
    await removeAccountMedia({ ...deps, uploaded: { idsOf: () => Promise.resolve([]) } }, BEA);
    expect(media.rows).toHaveLength(2);
    expect(removedEvents(published)).toEqual([]);
  });

  it("el handler lee los ids antes que quien se suscribe después (medios), y un fallo se registra sin romper el borrado", async () => {
    const { deps, media, uploaded } = await anaPlanWithTomPhoto();
    const events = createEventBus();
    const errors: string[] = [];
    let forgotten = false;
    registerPlanesAccountMedia({
      ...deps,
      events,
      logger: { error: (message: string) => void errors.push(message) },
      uploaded: { idsOf: (p) => (forgotten ? Promise.resolve([]) : uploaded.idsOf(p)) },
    });
    // Como `medios`: después olvida quién subió cada foto.
    events.subscribe("identidad.AccountDeleted", () => {
      forgotten = true;
      return Promise.resolve();
    });
    const deleted = {
      type: "identidad.AccountDeleted",
      authId: "auth-tom",
      profileId: TOM,
      occurredAt: new Date(),
    };
    await events.publish(deleted);
    expect(media.rows.filter((r) => r.sourceMediaId === PHOTO)).toEqual([]);

    const broken = createEventBus();
    registerPlanesAccountMedia({
      ...deps,
      events: broken,
      logger: { error: (message: string) => void errors.push(message) },
      uploaded: { idsOf: () => Promise.reject(new Error("base caída")) },
    });
    await broken.publish(deleted);
    expect(errors).toEqual([
      "planes: identidad.AccountDeleted (fotos en planes de otros) handler failed",
    ]);
  });
});
