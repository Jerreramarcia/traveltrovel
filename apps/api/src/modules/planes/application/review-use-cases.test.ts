import { DomainError } from "@app/shared";
import { describe, expect, it } from "vitest";
import {
  ANA,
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
  listMyPlans,
  saveDraft,
  startNewVersion,
  uploadDraftPhoto,
} from "./draft-use-cases.js";
import { approve, getForReview, listReviewQueue, reject, setFeatured } from "./review-use-cases.js";

async function failure(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    if (error instanceof DomainError) return { status: error.status, code: error.code };
    throw error;
  }
  return null;
}

describe("revisión: acceso", () => {
  it("quien no es revisor recibe 404 en todo", async () => {
    const { deps } = setupReview();
    const planId = await submitted(deps);
    for (const call of [
      () => listReviewQueue(deps, TOM),
      () => getForReview(deps, TOM, planId),
      () => approve(deps, TOM, planId),
      () => reject(deps, TOM, planId, { reasons: [{ reason: "other" }], note: null }),
      () => setFeatured(deps, TOM, planId, true),
    ]) {
      expect(await failure(call())).toEqual({ status: 404, code: "NOT_FOUND" });
    }
  });

  it("un revisor aprueba su propio plan", async () => {
    const { deps, trips, plans } = setupReview();
    trips.add(
      "00000000-0000-7000-8d05-0000000000f2",
      {
        trip: {
          name: "Mi viaje",
          destinationName: "Lisboa",
          timeZone: "Europe/Lisbon",
          startDate: "2027-03-10",
          days: 1,
        },
        stops: [
          {
            id: "00000000-0000-7000-8d05-0000000005b1",
            dayNumber: 1,
            position: 0,
            name: "P",
            lat: 38.7,
            lng: -9.1,
            startTime: "10:00",
            durationMinutes: 60,
            travelToNext: null,
            estimatedCost: 5,
          },
        ],
      },
      { [REVIEWER]: "organizer" },
    );
    const draft = await createDraft(deps, REVIEWER, "00000000-0000-7000-8d05-0000000000f2");
    await resubmit(deps, REVIEWER, draft.planId);
    const done = await approve(deps, REVIEWER, draft.planId);
    expect(done.status).toBe("published");
    expect((await plans.findById(draft.planId))?.publishedVersion).toBe(1);
  });
});

describe("cola y ficha de revisión", () => {
  it("lista la versión en revisión y la abre con su selección; un plan que no está en revisión da 404", async () => {
    const { deps } = setupReview();
    const planId = await submitted(deps);
    const queue = await listReviewQueue(deps, REVIEWER);
    expect(queue.map((p) => p.id)).toEqual([planId]);
    expect(queue[0]).toMatchObject({ status: "in_review", title: "Lisboa con amigos" });
    const review = await getForReview(deps, REVIEWER, planId);
    expect(review).toMatchObject({ id: planId, selection: [], version: 1 });
    await approve(deps, REVIEWER, planId);
    expect(await listReviewQueue(deps, REVIEWER)).toEqual([]);
    expect(await failure(getForReview(deps, REVIEWER, planId))).toEqual({
      status: 404,
      code: "NOT_FOUND",
    });
  });

  it("la ficha dice de cada foto si va con permiso o difuminada", async () => {
    const { deps, media } = setupReview();
    const planId = await submitted(deps);
    const listForPlan = media.listForPlan.bind(media);
    const rows = [
      { id: "00000000-0000-7000-8d05-00000000a001", people: "permission" as const },
      { id: "00000000-0000-7000-8d05-00000000a002", people: "blurred" as const },
    ];
    media.listForPlan = async (id, version) => [
      ...(await listForPlan(id, version)),
      ...rows.map((row, position) => ({
        ...row,
        planId: id,
        version,
        kind: "photo" as const,
        stopId: null,
        width: 100,
        height: 100,
        durationSeconds: null,
        sourceMediaId: null,
        blurredFrom: null,
        position,
      })),
    ];
    const review = await getForReview(deps, REVIEWER, planId);
    expect(review.media.map((m) => [m.id, m.people])).toEqual(rows.map((r) => [r.id, r.people]));
  });

  it("las copias que se hacen al enviar llevan «con permiso» y la difuminada, «difuminada»", async () => {
    const { deps, media } = setupReview();
    const created = await createDraft(deps, ANA, TRIP);
    const stopId = created.itinerary[0]?.stops[0]?.id ?? "";
    const tripPhoto = "00000000-0000-7000-8d05-0000000000c1";
    media.addTrip(tripPhoto);
    const blurred = await uploadDraftPhoto(deps, ANA, created.planId, {
      stopId,
      width: 800,
      height: 600,
      files: () => Promise.resolve({ image: new ArrayBuffer(8), thumb: new ArrayBuffer(4) }),
    });
    await saveDraft(deps, ANA, created.planId, {
      step: 3,
      peopleConfirmed: true,
      details: created.details,
      itinerary: created.itinerary,
      selection: [
        {
          stopId,
          source: { kind: "trip", mediaId: tripPhoto },
          position: 0,
          people: "permission",
        },
        {
          stopId,
          source: { kind: "plan", mediaId: blurred.mediaId },
          position: 1,
          people: "blurred",
        },
      ],
    });
    await resubmit(deps, ANA, created.planId);
    expect(media.copyCalls).toBe(1);
    const review = await getForReview(deps, REVIEWER, created.planId);
    expect(review.media.map((m) => m.people)).toEqual(["permission", "blurred"]);
    // La copiada es un medio nuevo del plan, no la foto del viaje.
    expect(review.media[0]?.id).not.toBe(tripPhoto);
    expect(review.media[1]?.id).toBe(blurred.mediaId);
  });

  it("la cola filtra por la versión: un plan publicado con la versión 2 en revisión aparece", async () => {
    const { deps } = setupReview();
    const planId = await submitted(deps);
    await approve(deps, REVIEWER, planId);
    await startNewVersion(deps, ANA, planId);
    await resubmit(deps, ANA, planId);
    const queue = await listReviewQueue(deps, REVIEWER);
    expect(queue.map((p) => p.id)).toEqual([planId]);
    expect(queue[0]).toMatchObject({ status: "published", publishedVersion: 1 });
  });
});

describe("aprobar", () => {
  it("publica la versión, la mete en la búsqueda, avisa y deja el borrador", async () => {
    const { deps, plans, search, published } = setupReview();
    const planId = await submitted(deps);
    const done = await approve(deps, REVIEWER, planId);
    expect(done).toMatchObject({ status: "published", publishedVersion: 1 });
    const plan = await plans.findById(planId);
    expect(plan).toMatchObject({ status: "published", publishedVersion: 1, currentVersion: 1 });
    const version = await plans.getVersion(planId, 1);
    expect(version?.state).toBe("published");
    expect(version?.publishedAt).not.toBeNull();
    expect((await search.search({ q: "Lisboa", limit: 10 })).ids).toContain(planId);
    expect(await plans.getDraft(planId, 1)).not.toBeNull();
    expect(published).toContainEqual(
      expect.objectContaining({
        type: "planes.PlanApproved",
        planId,
        authorProfileId: ANA,
        planTitle: "Lisboa con amigos",
      }),
    );
    expect(await failure(approve(deps, REVIEWER, planId))).toEqual({
      status: 409,
      code: "ID_CONFLICT",
    });
  });

  it("una versión nueva sustituye a la publicada y borra los medios de la vieja", async () => {
    const { deps, plans, media, search } = setupReview();
    const planId = await submitted(deps);
    await approve(deps, REVIEWER, planId);
    await startNewVersion(deps, ANA, planId);
    const draft = await getDraft(deps, ANA, planId);
    expect(draft.version).toBe(2);
    await resubmit(deps, ANA, planId);
    expect((await plans.findById(planId))?.publishedVersion).toBe(1);
    await approve(deps, REVIEWER, planId);
    expect(await plans.findById(planId)).toMatchObject({
      publishedVersion: 2,
      status: "published",
    });
    expect(media.deletedVersions).toEqual([{ planId, version: 1 }]);
    expect((await search.search({ q: "Lisboa", limit: 10 })).ids).toEqual([planId]);
  });

  it("al aprobar la versión 2 se quedan las fotos que pasaron de la 1 (y las difuminadas) aunque se borren del viaje", async () => {
    const { deps, media } = setupReview();
    const draft = await createDraft(deps, ANA, TRIP);
    const stopId = draft.itinerary[0]?.stops[0]?.id as string;
    const photo = "00000000-0000-7000-8d05-d0000000aaa1";
    media.addTrip(photo);
    const { mediaId: blurred } = await uploadDraftPhoto(deps, ANA, draft.planId, {
      stopId,
      width: 8,
      height: 6,
      blurredFrom: photo,
      files: () => Promise.resolve({ image: new ArrayBuffer(8), thumb: new ArrayBuffer(4) }),
    });
    await saveDraft(deps, ANA, draft.planId, {
      ...(await getDraft(deps, ANA, draft.planId)),
      selection: [
        { stopId, source: { kind: "trip", mediaId: photo }, position: 0, people: "permission" },
        { stopId, source: { kind: "plan", mediaId: blurred }, position: 1, people: "blurred" },
      ],
    });
    await resubmit(deps, ANA, draft.planId);
    await approve(deps, REVIEWER, draft.planId);
    media.removeTrip(photo);
    await startNewVersion(deps, ANA, draft.planId);
    await resubmit(deps, ANA, draft.planId);
    await approve(deps, REVIEWER, draft.planId);
    const v2 = media.rows.filter((r) => r.planId === draft.planId);
    expect(v2.map((r) => [r.version, r.people, r.sourceMediaId, r.blurredFrom])).toEqual([
      [2, "permission", photo, null],
      [2, "blurred", null, photo],
    ]);
  });

  it("al aprobar retira los medios que sobran de la selección", async () => {
    const { deps, media } = setupReview();
    const planId = await submitted(deps);
    media.rows.push({
      id: "00000000-0000-7000-8d05-d00000000001",
      planId,
      version: 1,
      kind: "photo",
      stopId: null,
      width: 10,
      height: 10,
      durationSeconds: null,
      position: 0,
      sourceMediaId: "00000000-0000-7000-8d05-d0000000ffff",
      blurredFrom: null,
      people: "none",
    });
    await approve(deps, REVIEWER, planId);
    expect(media.rows.filter((r) => r.planId === planId)).toEqual([]);
  });

  it("un plan que el autor había ocultado sigue oculto", async () => {
    const { deps, plans } = setupReview();
    const planId = await submitted(deps);
    await approve(deps, REVIEWER, planId);
    const { hidePlan } = await import("./draft-use-cases.js");
    await hidePlan(deps, ANA, planId);
    await startNewVersion(deps, ANA, planId);
    await resubmit(deps, ANA, planId);
    await approve(deps, REVIEWER, planId);
    expect((await plans.findById(planId))?.status).toBe("hidden");
  });
});

describe("rechazar", () => {
  it("sin motivos da 400 y no cambia nada", async () => {
    const { deps, plans } = setupReview();
    const planId = await submitted(deps);
    expect(await failure(reject(deps, REVIEWER, planId, { reasons: [], note: null }))).toEqual({
      status: 400,
      code: "INVALID_REQUEST",
    });
    expect((await plans.getVersion(planId, 1))?.state).toBe("in_review");
  });

  it("el autor ve el rechazo, avisa, y reenviar vuelve a in_review y lo quita", async () => {
    const { deps, plans, published } = setupReview();
    const planId = await submitted(deps);
    const stop = (await getDraft(deps, ANA, planId)).itinerary[0]?.stops[0]?.id as string;
    const done = await reject(deps, REVIEWER, planId, {
      reasons: [{ reason: "missing_prices", stopIds: [stop] }],
      note: "Faltan precios",
    });
    expect(done.status).toBe("rejected");
    expect(await plans.getVersion(planId, 1)).toMatchObject({ state: "rejected" });
    const mine = await listMyPlans(deps, ANA);
    expect(mine[0]?.rejection).toMatchObject({
      reasons: [{ reason: "missing_prices", stopIds: [stop] }],
      note: "Faltan precios",
    });
    expect(published).toContainEqual(
      expect.objectContaining({ type: "planes.PlanRejected", planId, authorProfileId: ANA }),
    );
    expect(
      await failure(reject(deps, REVIEWER, planId, { reasons: [{ reason: "other" }], note: null })),
    ).toEqual({
      status: 409,
      code: "ID_CONFLICT",
    });

    await resubmit(deps, ANA, planId);
    expect((await plans.findById(planId))?.status).toBe("in_review");
    const again = await listMyPlans(deps, ANA);
    expect(again[0]).toMatchObject({ status: "in_review", rejection: null });
  });

  it("cada foto rechazada dice su parada", async () => {
    const { deps, media } = setupReview();
    const planId = await submitted(deps);
    const stop = (await getDraft(deps, ANA, planId)).itinerary[0]?.stops[0]?.id as string;
    const mediaId = "00000000-0000-7000-8d05-0000000000c1";
    media.rows.push({
      planId,
      version: 1,
      id: mediaId,
      kind: "photo",
      stopId: stop,
      width: 100,
      height: 100,
      durationSeconds: null,
      position: 0,
      people: "none",
    } as (typeof media.rows)[number]);
    await reject(deps, REVIEWER, planId, {
      reasons: [{ reason: "photos_not_own", mediaIds: [mediaId] }],
      note: null,
    });
    const mine = await listMyPlans(deps, ANA);
    expect(mine[0]?.rejection?.reasons[0]).toMatchObject({
      mediaIds: [mediaId],
      media: [{ mediaId, stopId: stop }],
    });
  });

  it("una parada que no es del plan da 400", async () => {
    const { deps } = setupReview();
    const planId = await submitted(deps);
    expect(
      await failure(
        reject(deps, REVIEWER, planId, {
          reasons: [{ reason: "other", stopIds: ["00000000-0000-7000-8d05-ffffffffffff"] }],
          note: null,
        }),
      ),
    ).toEqual({ status: 400, code: "INVALID_REQUEST" });
  });

  it("rechazar la versión 2 deja publicada la 1", async () => {
    const { deps, plans } = setupReview();
    const planId = await submitted(deps);
    await approve(deps, REVIEWER, planId);
    await startNewVersion(deps, ANA, planId);
    await resubmit(deps, ANA, planId);
    await reject(deps, REVIEWER, planId, { reasons: [{ reason: "other" }], note: null });
    expect(await plans.findById(planId)).toMatchObject({
      status: "published",
      publishedVersion: 1,
    });
    const mine = await listMyPlans(deps, ANA);
    expect(mine[0]?.rejection).not.toBeNull();
  });
});

describe("destacar", () => {
  it("destaca un plan publicado, lo reindexa y no deja destacar uno sin publicar", async () => {
    const { deps, plans, search } = setupReview();
    const planId = await submitted(deps);
    expect(await failure(setFeatured(deps, REVIEWER, planId, true))).toEqual({
      status: 409,
      code: "ID_CONFLICT",
    });
    await approve(deps, REVIEWER, planId);
    const done = await setFeatured(deps, REVIEWER, planId, true);
    expect(done.featured).toBe(true);
    expect((await plans.findById(planId))?.featured).toBe(true);
    expect((await search.search({ featured: true, limit: 10 })).ids).toEqual([planId]);
  });
});

describe("insignia «Plan probado»", () => {
  const badgeEvents = (published: { type: string }[]) =>
    published.filter((e) => e.type === "planes.BadgeGranted" || e.type === "planes.BadgeDenied");

  it("concederla al aprobar pone verified, quién y cuándo, y publica BadgeGranted", async () => {
    const { deps, plans, published, search } = setupReview();
    const planId = await submittedWithBadge(deps);
    const done = await approve(deps, REVIEWER, planId, { badge: { grant: true, reason: null } });
    expect(done).toMatchObject({ status: "published", verified: true });
    expect(await plans.findById(planId)).toMatchObject({
      verified: true,
      verifiedBy: REVIEWER,
      verifiedAt: deps.now(),
    });
    expect(published.map((e) => e.type)).toEqual(["planes.PlanApproved", "planes.BadgeGranted"]);
    expect(badgeEvents(published)[0]).toMatchObject({
      planId,
      planTitle: "Lisboa con amigos",
      authorProfileId: ANA,
    });
    expect((await search.search({ verified: true, limit: 20 })).ids).toEqual([planId]);
  });

  it("aprobar sin decidir la insignia que se pidió da 400 y no publica nada", async () => {
    const { deps, plans, published } = setupReview();
    const planId = await submittedWithBadge(deps);
    expect(await failure(approve(deps, REVIEWER, planId))).toEqual({
      status: 400,
      code: "INVALID_REQUEST",
    });
    expect(await failure(approve(deps, REVIEWER, planId, {}))).toEqual({
      status: 400,
      code: "INVALID_REQUEST",
    });
    expect((await plans.findById(planId))?.status).toBe("in_review");
    expect(published).toEqual([]);
  });

  it("negarla publica el plan igual y manda BadgeDenied con su motivo; sin motivo, 400", async () => {
    const { deps, plans, published } = setupReview();
    const planId = await submittedWithBadge(deps);
    expect(
      await failure(approve(deps, REVIEWER, planId, { badge: { grant: false, reason: null } })),
    ).toEqual({ status: 400, code: "INVALID_REQUEST" });
    const done = await approve(deps, REVIEWER, planId, {
      badge: { grant: false, reason: "Pocas fotos con fecha del viaje" },
    });
    expect(done).toMatchObject({ status: "published", verified: false });
    expect((await plans.findById(planId))?.verified ?? false).toBe(false);
    expect(badgeEvents(published)).toEqual([
      expect.objectContaining({
        type: "planes.BadgeDenied",
        planId,
        planTitle: "Lisboa con amigos",
        authorProfileId: ANA,
        reason: "Pocas fotos con fecha del viaje",
      }),
    ]);
    expect(await plans.latestReview(planId, 1)).toMatchObject({
      decision: "approved",
      badgeDecision: "denied",
      badgeReason: "Pocas fotos con fecha del viaje",
    });
  });

  it("no se concede una insignia que no se pidió", async () => {
    const { deps } = setupReview();
    const planId = await submitted(deps);
    expect(
      await failure(approve(deps, REVIEWER, planId, { badge: { grant: true, reason: null } })),
    ).toEqual({ status: 400, code: "INVALID_REQUEST" });
  });

  it("una versión nueva aprobada sin tocar la insignia la conserva", async () => {
    const { deps, plans, published } = setupReview();
    const planId = await submittedWithBadge(deps);
    await approve(deps, REVIEWER, planId, { badge: { grant: true, reason: null } });
    await startNewVersion(deps, ANA, planId);
    expect((await getDraft(deps, ANA, planId)).badgeRequested).toBe(false);
    await resubmit(deps, ANA, planId);
    await approve(deps, REVIEWER, planId);
    expect(await plans.findById(planId)).toMatchObject({ verified: true, publishedVersion: 2 });
    expect(badgeEvents(published)).toHaveLength(1);
  });

  it("aprobar con { grant: false } un plan ya verificado se la quita", async () => {
    const { deps, plans, search } = setupReview();
    const planId = await submittedWithBadge(deps);
    await approve(deps, REVIEWER, planId, { badge: { grant: true, reason: null } });
    await startNewVersion(deps, ANA, planId);
    await resubmit(deps, ANA, planId);
    const done = await approve(deps, REVIEWER, planId, { badge: { grant: false, reason: null } });
    expect(done.verified).toBe(false);
    expect((await plans.findById(planId))?.verified ?? false).toBe(false);
    expect((await search.search({ verified: true, limit: 20 })).ids).toEqual([]);
  });

  it("la revisora ve si se pidió, si ya la tiene y las pruebas de cada parada y día", async () => {
    const { deps, media } = setupReview();
    const created = await createDraft(deps, ANA, TRIP);
    const [first, second] = created.itinerary[0]?.stops ?? [];
    const third = created.itinerary[1]?.stops[0];
    if (!first || !second || !third) throw new Error("faltan paradas");
    const photo = (n: number) => `00000000-0000-7000-8d05-d0000000ee0${String(n)}`;
    // Día 1 del viaje (el 10 de marzo) y día 3 (el 12), que es el día 2 del plan.
    // Cada foto está colocada en el viaje en la parada de la que sale la del plan.
    media.addTrip(photo(1), "photo", true, {
      stopId: first.sourceStopId,
      takenAt: "2027-03-10T09:30",
      dayNumber: 1,
      placedBy: "gps",
    });
    media.addTrip(photo(2), "photo", true, {
      stopId: second.sourceStopId,
      takenAt: "2027-03-10T10:10",
      dayNumber: 1,
      placedBy: "manual",
    });
    media.addTrip(photo(3), "photo", true, {
      stopId: third.sourceStopId,
      takenAt: "2027-03-12T09:00",
      dayNumber: 3,
      placedBy: "gps",
    });
    await saveDraft(deps, ANA, created.planId, {
      ...(await getDraft(deps, ANA, created.planId)),
      selection: [first, second, third].map((stop, i) => ({
        stopId: stop.id,
        source: { kind: "trip" as const, mediaId: photo(i + 1) },
        position: 0,
        people: "none" as const,
      })),
    });
    await resubmit(deps, ANA, created.planId, { badgeRequested: true });
    const view = await getForReview(deps, REVIEWER, created.planId);
    expect(view.badge.requested).toBe(true);
    expect(view.badge.current).toBe(false);
    expect(
      view.badge.evidence?.stops.map((s) => [s.stopId, s.tripPhotos, s.datedInTrip, s.placedByGps]),
    ).toEqual([
      [first.id, 1, 1, 1],
      [second.id, 1, 1, 0],
      [third.id, 1, 1, 1],
    ]);
    expect(view.badge.evidence?.summary).toEqual({ stopsWithEvidence: 2, totalStops: 3 });
    expect(view.badge.evidence?.days.map((d) => d.dayNumber)).toEqual([1, 2]);
  });

  it("una foto con GPS copiada en varias paradas solo prueba la suya; cuentan las del viaje aunque no se copien", async () => {
    const { deps, media } = setupReview();
    const created = await createDraft(deps, ANA, TRIP);
    const [first, second] = created.itinerary[0]?.stops ?? [];
    const third = created.itinerary[1]?.stops[0];
    if (!first || !second || !third) throw new Error("faltan paradas");
    const gps = "00000000-0000-7000-8d05-d0000000ef01";
    const unused = "00000000-0000-7000-8d05-d0000000ef02";
    media.addTrip(gps, "photo", true, {
      stopId: first.sourceStopId,
      takenAt: "2027-03-10T09:30",
      dayNumber: 1,
      placedBy: "gps",
    });
    // Colocada en la tercera parada del viaje y no elegida para el plan: también cuenta.
    media.addTrip(unused, "photo", true, {
      stopId: third.sourceStopId,
      takenAt: "2027-03-12T11:00",
      dayNumber: 3,
      placedBy: "gps",
    });
    await saveDraft(deps, ANA, created.planId, {
      ...(await getDraft(deps, ANA, created.planId)),
      selection: [first, second, third].map((stop, i) => ({
        stopId: stop.id,
        source: { kind: "trip" as const, mediaId: gps },
        position: i,
        people: "none" as const,
      })),
    });
    await resubmit(deps, ANA, created.planId, { badgeRequested: true });
    const view = await getForReview(deps, REVIEWER, created.planId);
    expect(
      view.badge.evidence?.stops.map((s) => [s.stopId, s.tripPhotos, s.datedInTrip, s.placedByGps]),
    ).toEqual([
      [first.id, 1, 1, 1],
      [second.id, 0, 0, 0],
      [third.id, 1, 1, 1],
    ]);
    expect(view.badge.evidence?.summary).toEqual({ stopsWithEvidence: 2, totalStops: 3 });
  });

  it("sin pedirla ni tenerla no hay pruebas", async () => {
    const { deps } = setupReview();
    const planId = await submitted(deps);
    expect((await getForReview(deps, REVIEWER, planId)).badge).toEqual({
      requested: false,
      current: false,
      evidence: null,
    });
  });
});
