import { DomainError } from "@app/shared";
import { describe, expect, it } from "vitest";
import { FakeSavedPlans } from "../testing/fakes.js";
import {
  ANA,
  BEA,
  REVIEWER,
  resubmit,
  setupReview,
  submitted,
  submittedWithBadge,
  TOM,
  TRIP,
} from "../testing/review-setup.js";
import {
  createDraft,
  getDraft,
  hidePlan,
  listMyPlans,
  saveDraft,
  showPlan,
  startNewVersion,
  submitDraft,
} from "./draft-use-cases.js";
import {
  applyRating,
  creatorRating,
  removeMediaBySource,
  removePlan,
  removePlanMedia,
  revokeBadge,
} from "./moderation.js";
import { getPublicPlan, listPublicPlans, type PublicPlanDeps } from "./public-use-cases.js";
import { approve, listReviewQueue } from "./review-use-cases.js";

async function failure(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    if (error instanceof DomainError) return { status: error.status, code: error.code };
    throw error;
  }
  return null;
}

/** Instantes en orden para las notas: AT(1) < AT(2) < … */
const AT = (n: number) => new Date(Date.UTC(2027, 0, 1, 12, 0, n));

/** Un plan de Ana publicado (versión 1). */
async function published(deps: Parameters<typeof submitted>[0]) {
  const planId = await submitted(deps);
  await approve(deps, REVIEWER, planId);
  return planId;
}

function publicDeps(base: ReturnType<typeof setupReview>, saved = new FakeSavedPlans()) {
  const deps: PublicPlanDeps = {
    plans: base.plans,
    search: base.search,
    media: {
      listForPlan: (planId, version) => base.media.listForPlan(planId, version),
      serve: () => Promise.resolve(null),
    },
    saved,
    authors: base.deps.authors,
    hidden: { of: () => Promise.resolve([]) },
  };
  return deps;
}

describe("retirar un plan", () => {
  it("lo pone removed, lo saca del índice y su autor no puede ocultarlo ni mostrarlo", async () => {
    const base = setupReview();
    const { deps, plans, search } = base;
    const planId = await published(deps);
    const done = await removePlan(deps, planId, "offensive");
    expect(done).toEqual({ authorProfileId: ANA, title: "Lisboa con amigos" });
    expect(await plans.findById(planId)).toMatchObject({
      status: "removed",
      removedReason: "offensive",
      removedAt: deps.now(),
    });
    expect((await search.search({ limit: 20 })).ids).toEqual([]);
    expect((await listPublicPlans(publicDeps(base), { limit: 20 }, null)).plans).toEqual([]);
    for (const call of [hidePlan(deps, ANA, planId), showPlan(deps, ANA, planId)]) {
      expect(await failure(call)).toEqual({ status: 409, code: "ID_CONFLICT" });
    }
    const [mine] = await listMyPlans(deps, ANA);
    expect(mine).toMatchObject({
      status: "removed",
      removal: { reason: "offensive", at: deps.now().toISOString() },
      hiddenAt: null,
    });
  });

  it("un plan que no existe o nunca se publicó da null", async () => {
    const { deps } = setupReview();
    expect(await removePlan(deps, "00000000-0000-7000-8d05-ffffffffffff", "spam")).toBeNull();
    const created = await createDraft(deps, ANA, TRIP);
    expect(await removePlan(deps, created.planId, "spam")).toBeNull();
  });

  it("quien lo guardó lo sigue leyendo con el aviso; los demás, 404", async () => {
    const base = setupReview();
    const planId = await published(base.deps);
    await removePlan(base.deps, planId, "spam");
    const saved = new FakeSavedPlans();
    saved.save(BEA, planId);
    const deps = publicDeps(base, saved);
    expect(await getPublicPlan(deps, BEA, planId)).toMatchObject({
      hiddenByAuthor: true,
      saved: true,
    });
    expect(await getPublicPlan(deps, ANA, planId)).toMatchObject({ hiddenByAuthor: true });
    expect(await failure(getPublicPlan(deps, TOM, planId))).toEqual({
      status: 404,
      code: "NOT_FOUND",
    });
    expect(await failure(getPublicPlan(deps, null, planId))).toEqual({
      status: 404,
      code: "NOT_FOUND",
    });
  });

  it("una versión nueva aprobada de un plan retirado lo deja published", async () => {
    const { deps, plans, search } = setupReview();
    const planId = await published(deps);
    await removePlan(deps, planId, "spam");
    await startNewVersion(deps, ANA, planId);
    await resubmit(deps, ANA, planId);
    expect((await plans.findById(planId))?.status).toBe("removed");
    await approve(deps, REVIEWER, planId);
    const plan = await plans.findById(planId);
    expect(plan?.status).toBe("published");
    expect(plan?.removedAt ?? null).toBeNull();
    expect((await listMyPlans(deps, ANA))[0]?.removal).toBeNull();
    expect((await search.search({ limit: 20 })).ids).toEqual([planId]);
  });
});

describe("retirar un plan con una versión en revisión", () => {
  it("la versión enviada antes de retirarlo vuelve a borrador: aprobarla da 409 y hay que reenviarla", async () => {
    const base = setupReview();
    const { deps, plans } = base;
    const planId = await published(deps);
    await startNewVersion(deps, ANA, planId);
    await resubmit(deps, ANA, planId);
    expect((await plans.getVersion(planId, 2))?.state).toBe("in_review");
    await removePlan(deps, planId, "spam");
    expect((await plans.getVersion(planId, 2))?.state).toBe("draft");
    expect(await failure(approve(deps, REVIEWER, planId))).toEqual({
      status: 409,
      code: "ID_CONFLICT",
    });
    expect((await listReviewQueue(deps, REVIEWER)).map((p) => p.id)).not.toContain(planId);
    expect((await plans.findById(planId))?.status).toBe("removed");
    // Reenviada después de la retirada, ya se puede aprobar y vuelve a publicado.
    await resubmit(deps, ANA, planId);
    const done = await approve(deps, REVIEWER, planId);
    expect(done).toMatchObject({ status: "published", publishedVersion: 2, removal: null });
  });
});

describe("quitar fotos de un plan", () => {
  const PHOTO = "00000000-0000-7000-8d05-d0000000bb01";
  const OTHER = "00000000-0000-7000-8d05-d0000000bb02";

  /** Plan publicado con dos fotos del viaje en su primera parada y una versión 2 en curso. */
  async function withPhotos(base: ReturnType<typeof setupReview>) {
    const { deps, media } = base;
    media.addTrip(PHOTO);
    media.addTrip(OTHER);
    const created = await createDraft(deps, ANA, TRIP);
    const stopId = created.itinerary[0]?.stops[0]?.id as string;
    await saveDraft(deps, ANA, created.planId, {
      ...(await getDraft(deps, ANA, created.planId)),
      selection: [PHOTO, OTHER].map((mediaId, position) => ({
        stopId,
        source: { kind: "trip" as const, mediaId },
        position,
        people: "none" as const,
      })),
    });
    await resubmit(deps, ANA, created.planId);
    await approve(deps, REVIEWER, created.planId);
    await startNewVersion(deps, ANA, created.planId);
    const v1 = media.rows.find((r) => r.version === 1 && r.sourceMediaId === PHOTO);
    if (!v1) throw new Error("sin copia");
    return { planId: created.planId, mediaId: v1.id };
  }

  it("la quita de la versión publicada y de la versión en curso, y no se puede volver a copiar", async () => {
    const base = setupReview();
    const { deps, media } = base;
    const { planId, mediaId } = await withPhotos(base);
    expect(media.rows.filter((r) => r.sourceMediaId === PHOTO)).toHaveLength(2);
    const done = await removePlanMedia(deps, planId, mediaId, "photo_not_own");
    expect(done).toEqual({ authorProfileId: ANA, title: "Lisboa con amigos" });
    expect(media.rows.filter((r) => r.sourceMediaId === PHOTO)).toEqual([]);
    expect(media.rows.filter((r) => r.sourceMediaId === OTHER)).toHaveLength(2);
    const ficha = await getPublicPlan(publicDeps(base), null, planId);
    expect(ficha.media).toHaveLength(1);
    // La versión en curso ya no la elige.
    const draft = await getDraft(deps, ANA, planId);
    expect(draft.selection).toHaveLength(1);
    // Volver a elegirla del viaje: al enviar, 422.
    const stopId = draft.itinerary[0]?.stops[0]?.id as string;
    await saveDraft(deps, ANA, planId, {
      ...draft,
      selection: [
        ...draft.selection,
        { stopId, source: { kind: "trip", mediaId: PHOTO }, position: 5, people: "none" },
      ],
    });
    expect(await failure(submitDraft(deps, ANA, planId, { confirmed: true }))).toEqual({
      status: 422,
      code: "PLAN_MEDIA_BLOCKED",
    });
  });

  it("una retirada que llega entre la comprobación y el envío no deja la foto en la versión en revisión", async () => {
    const base = setupReview();
    const { deps, media, plans } = base;
    const { planId } = await withPhotos(base);
    const NEW = "00000000-0000-7000-8d05-d0000000bb03";
    media.addTrip(NEW);
    const draft = await getDraft(deps, ANA, planId);
    const stopId = draft.itinerary[0]?.stops[0]?.id as string;
    await saveDraft(deps, ANA, planId, {
      ...draft,
      selection: [
        ...draft.selection,
        { stopId, source: { kind: "trip", mediaId: NEW }, position: 5, people: "none" },
      ],
    });
    // La moderación bloquea la foto mientras se copia (después de la primera comprobación).
    const copyFromTrip = media.copyFromTrip.bind(media);
    media.copyFromTrip = async (...args) => {
      await plans.blockMedia(planId, [NEW]);
      return copyFromTrip(...args);
    };
    expect(await failure(submitDraft(deps, ANA, planId, { confirmed: true }))).toEqual({
      status: 422,
      code: "PLAN_MEDIA_BLOCKED",
    });
    expect(media.rows.filter((r) => r.sourceMediaId === NEW)).toEqual([]);
    expect((await plans.getVersion(planId, 2))?.state).not.toBe("in_review");
  });

  it("un medio que no es del plan da null y no toca nada", async () => {
    const base = setupReview();
    const { planId } = await withPhotos(base);
    expect(
      await removePlanMedia(base.deps, planId, "00000000-0000-7000-8d05-d000000fffff", "x"),
    ).toBeNull();
    expect(base.media.rows).toHaveLength(4);
  });

  it("removeMediaBySource la quita de todos los planes y dice cuántas de cada uno", async () => {
    const base = setupReview();
    const { deps, media, trips } = base;
    const { planId } = await withPhotos(base);
    // Un segundo plan, de Bea, con la misma foto.
    const second = "00000000-0000-7000-8d05-0000000000f9";
    trips.add(
      second,
      {
        trip: {
          name: "Lisboa otra vez",
          destinationName: "Lisboa",
          timeZone: "Europe/Lisbon",
          startDate: "2027-04-10",
          days: 1,
        },
        stops: [
          {
            id: "00000000-0000-7000-8d05-0000000005c1",
            dayNumber: 1,
            position: 0,
            name: "Miradouro",
            lat: 38.7,
            lng: -9.1,
            startTime: "10:00",
            durationMinutes: 60,
            travelToNext: null,
            estimatedCost: 0,
          },
        ],
      },
      { [BEA]: "organizer" },
    );
    const other = await createDraft(deps, BEA, second);
    await saveDraft(deps, BEA, other.planId, {
      ...(await getDraft(deps, BEA, other.planId)),
      selection: [
        {
          stopId: other.itinerary[0]?.stops[0]?.id as string,
          source: { kind: "trip", mediaId: PHOTO },
          position: 0,
          people: "none",
        },
      ],
    });
    await resubmit(deps, BEA, other.planId);
    await approve(deps, REVIEWER, other.planId);

    const touched = await removeMediaBySource(deps, [PHOTO]);
    expect(touched).toEqual(
      expect.arrayContaining([
        { planId, authorProfileId: ANA, title: "Lisboa con amigos", removed: 1 },
        { planId: other.planId, authorProfileId: BEA, title: "Lisboa otra vez", removed: 1 },
      ]),
    );
    expect(touched).toHaveLength(2);
    expect(media.rows.filter((r) => r.sourceMediaId === PHOTO)).toEqual([]);
    expect(await removeMediaBySource(deps, [PHOTO])).toEqual([]);
    expect(await removeMediaBySource(deps, [])).toEqual([]);
  });
});

describe("quitar la insignia", () => {
  it("revokeBadge la quita y reindexa; en un plan sin ella no hace nada", async () => {
    const { deps, plans, search } = setupReview();
    const planId = await submittedWithBadge(deps);
    await approve(deps, REVIEWER, planId, { badge: { grant: true, reason: null } });
    expect(await revokeBadge(deps, planId)).toBe(true);
    expect((await plans.findById(planId))?.verified ?? false).toBe(false);
    expect((await search.search({ verified: true, limit: 20 })).ids).toEqual([]);
    expect(await revokeBadge(deps, planId)).toBe(false);
    expect(await revokeBadge(deps, "00000000-0000-7000-8d05-ffffffffffff")).toBe(false);
  });
});

describe("la copia de la nota", () => {
  it("guarda la nota que llega, la reindexa e ignora un plan que no existe", async () => {
    const { deps, plans, search } = setupReview();
    const planId = await published(deps);
    await applyRating(deps, { planId, average: 4.5, count: 2, occurredAt: AT(1) });
    expect(await plans.findById(planId)).toMatchObject({ ratingAvg: 4.5, ratingCount: 2 });
    expect((await search.search({ minRating: 4.5, limit: 20 })).ids).toEqual([planId]);
    await applyRating(deps, { planId, average: null, count: 0, occurredAt: AT(2) });
    expect((await search.search({ minRating: 4.5, limit: 20 })).ids).toEqual([]);
    await expect(
      applyRating(deps, {
        planId: "00000000-0000-7000-8d05-ffffffffffff",
        average: 5,
        count: 1,
        occurredAt: AT(3),
      }),
    ).resolves.toBeUndefined();
  });

  it("una nota que llega tarde (calculada antes que la última) no pisa la última ni el índice", async () => {
    const { deps, plans, search } = setupReview();
    const planId = await published(deps);
    await applyRating(deps, { planId, average: 3, count: 2, occurredAt: AT(6) });
    await applyRating(deps, { planId, average: 5, count: 1, occurredAt: AT(5) });
    expect(await plans.findById(planId)).toMatchObject({ ratingAvg: 3, ratingCount: 2 });
    expect((await search.search({ minRating: 4.5, limit: 20 })).ids).toEqual([]);
  });

  it("la nota del creador es la media ponderada de sus planes visibles", async () => {
    const { deps } = setupReview();
    expect(await creatorRating(deps, ANA)).toEqual({ average: null, count: 0 });
    const planId = await published(deps);
    await applyRating(deps, { planId, average: 4, count: 3, occurredAt: AT(1) });
    expect(await creatorRating(deps, ANA)).toEqual({ average: 4, count: 3 });
    await hidePlan(deps, ANA, planId);
    expect(await creatorRating(deps, ANA)).toEqual({ average: null, count: 0 });
  });
});
