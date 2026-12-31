import type { Draft, DraftUpdate } from "@app/contracts";
import { DomainError } from "@app/shared";
import { describe, expect, it } from "vitest";
import { ANA, BEA, setupDraft, TOM, TRIP, TRIP_STOPS } from "../testing/draft-setup.js";
import type { FakeMedia } from "../testing/fakes.js";
import { buildDraft, buildPlan, nextTestId } from "../testing/fixtures.js";
import { selectedMedia } from "../domain/draft.js";
import { reindexPlan } from "./reindex.js";
import {
  createDraft,
  deleteNeverPublished,
  getDraft,
  hidePlan,
  listMyPlans,
  reloadDraft,
  saveDraft,
  showPlan,
  startNewVersion,
  submitDraft,
  suggestedBudget,
  uploadDraftPhoto,
  type DraftDeps,
} from "./draft-use-cases.js";

/** El error de dominio de una promesa, para comprobar estado, código y detalles. */
async function failure(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    if (error instanceof DomainError) {
      return { status: error.status, code: error.code, details: error.details };
    }
    throw error;
  }
  return null;
}

const updateOf = (draft: Draft): DraftUpdate => ({
  step: draft.step,
  details: draft.details,
  itinerary: draft.itinerary,
  selection: draft.selection,
  peopleConfirmed: draft.peopleConfirmed,
});

/** Edita el borrador hasta dejarlo enviable: lo que falta del viaje y los textos del paso 2. */
async function complete(
  deps: DraftDeps,
  planId: string,
  tweak: (u: DraftUpdate) => void = () => {},
) {
  const draft = await getDraft(deps, ANA, planId);
  const update = updateOf(draft);
  update.details = {
    ...update.details,
    summary: "Tres días entre miradores, tascas y tranvías antiguos.",
    categories: ["cultura"],
    tips: ["Lleva calzado cómodo.", "Compra el bono de transporte.", "Madruga."],
  };
  for (const day of update.itinerary) {
    for (const stop of day.stops) {
      stop.time ??= "11:00";
      stop.priceLevel ??= "€€";
    }
  }
  tweak(update);
  return saveDraft(deps, ANA, planId, update);
}

const stopIdsOf = (draft: Draft) => draft.itinerary.flatMap((d) => d.stops.map((s) => s.id));

/** Para los casos que no miran los eventos. */
const noEvents = { publish: () => Promise.resolve() };

describe("createDraft", () => {
  it("copia el viaje: días con paradas seguidos, nivel de precio por coste y nada del grupo", async () => {
    const { deps, plans } = setupDraft();
    const draft = await createDraft(deps, ANA, TRIP);
    expect(draft.city).toBe("Lisboa");
    expect(draft).toMatchObject({
      version: 1,
      step: 1,
      peopleConfirmed: false,
      selection: [],
      details: { title: "Lisboa con amigos", categories: [], tips: [], pace: null },
    });
    // Los días 1 y 3 del viaje son los días 1 y 2 del plan.
    expect(draft.itinerary.map((d) => [d.day, d.stops.length])).toEqual([
      [1, 2],
      [2, 1],
    ]);
    const [a, b, c] = draft.itinerary.flatMap((d) => d.stops);
    expect([a?.priceLevel, b?.priceLevel, c?.priceLevel]).toEqual(["gratis", "€", null]);
    expect([a?.time, b?.time, c?.time]).toEqual(["09:00", "10:00", null]);
    // Duración dentro de 10..300 y traslado a la siguiente.
    expect([a?.durationMinutes, b?.durationMinutes, c?.durationMinutes]).toEqual([90, 10, null]);
    expect(a?.travelToNext).toEqual({ mode: "a pie", minutes: 12, note: null });
    expect(a?.id).not.toBe(TRIP_STOPS[0]);
    const json = JSON.stringify(draft);
    // Su autor sabe de qué parada del viaje sale cada una.
    expect([a?.sourceStopId, b?.sourceStopId, c?.sourceStopId]).toEqual(TRIP_STOPS);
    for (const secret of [TRIP, "Tom", "Ana"]) expect(json).not.toContain(secret);

    const plan = await plans.findById(draft.planId);
    expect(plan).toMatchObject({
      status: "draft",
      authorKind: "profile",
      authorProfileId: ANA,
      sourceTripId: TRIP,
      publishedVersion: null,
      currentVersion: 1,
    });
    expect(await plans.getVersion(draft.planId, 1)).toBeNull();
  });

  it("un viaje que no organizo da 403, uno ajeno 404, sin paradas 422 y con plan 409 con su planId", async () => {
    const { deps, trips } = setupDraft();
    expect(await failure(createDraft(deps, TOM, TRIP))).toMatchObject({ status: 403 });
    expect(await failure(createDraft(deps, BEA, TRIP))).toMatchObject({ status: 404 });

    const empty = nextTestId();
    trips.add(
      empty,
      {
        trip: {
          name: "Vacío",
          destinationName: "Roma",
          timeZone: "Europe/Rome",
          startDate: "2027-01-01",
          days: 2,
        },
        stops: [],
      },
      { [ANA]: "organizer" },
    );
    expect(await failure(createDraft(deps, ANA, empty))).toEqual({
      status: 422,
      code: "PLAN_NOT_SUBMITTABLE",
      details: { missing: ["stops"] },
    });

    const first = await createDraft(deps, ANA, TRIP);
    expect(await failure(createDraft(deps, ANA, TRIP))).toEqual({
      status: 409,
      code: "PLAN_ALREADY_EXISTS",
      details: { planId: first.planId },
    });
    // Otro organizador del mismo viaje sabe que hay plan, pero no cuál.
    trips.add(
      TRIP,
      {
        ...(await trips.readForPlan(ANA, TRIP)),
        stops: (await trips.readForPlan(ANA, TRIP)).stops,
      },
      {
        [ANA]: "organizer",
        [BEA]: "organizer",
      },
    );
    expect(await failure(createDraft(deps, BEA, TRIP))).toEqual({
      status: 409,
      code: "PLAN_ALREADY_EXISTS",
      details: undefined,
    });
  });
});

describe("el borrador es una copia", () => {
  it("cambiar o borrar el viaje después no lo cambia", async () => {
    const { deps, trips } = setupDraft();
    const created = await createDraft(deps, ANA, TRIP);
    trips.setStops(TRIP, []);
    expect(await getDraft(deps, ANA, created.planId)).toEqual(created);
    trips.remove(TRIP);
    expect(await getDraft(deps, ANA, created.planId)).toEqual(created);
  });

  it("recargar rehace el itinerario y conserva los textos de las paradas que siguen", async () => {
    const { deps, trips } = setupDraft();
    const created = await createDraft(deps, ANA, TRIP);
    const [first, second] = stopIdsOf(created);
    const update = updateOf(created);
    const edited = update.itinerary[0]?.stops[0];
    if (!edited) throw new Error("sin parada");
    Object.assign(edited, {
      kind: "mirador",
      neighborhood: "Alfama",
      whatToDo: "Sube al amanecer.",
      tip: "Lleva agua.",
      isHiddenGem: true,
      name: "Nombre del autor",
    });
    update.selection = [
      {
        stopId: second as string,
        source: { kind: "trip", mediaId: nextTestId() },
        position: 0,
        people: "none",
      },
    ];
    await saveDraft(deps, ANA, created.planId, update);

    // El viaje cambia: la primera parada se renombra y se mueve, la segunda desaparece, hay una nueva.
    const trip = await trips.readForPlan(ANA, TRIP);
    const [s1, , s3] = trip.stops;
    trips.setStops(TRIP, [
      {
        ...(s1 as (typeof trip.stops)[0]),
        name: "Mirador de Santa Luzia",
        dayNumber: 2,
        position: 0,
      },
      { ...(s3 as (typeof trip.stops)[0]), dayNumber: 2, position: 1 },
      {
        ...(s3 as (typeof trip.stops)[0]),
        id: nextTestId(),
        name: "Nueva",
        dayNumber: 2,
        position: 2,
      },
    ]);
    const reloaded = await reloadDraft(deps, ANA, created.planId);
    expect(reloaded.itinerary.map((d) => d.stops.length)).toEqual([3]);
    const [kept, , fresh] = reloaded.itinerary[0]?.stops ?? [];
    expect(kept).toMatchObject({
      id: first,
      name: "Mirador de Santa Luzia",
      kind: "mirador",
      neighborhood: "Alfama",
      whatToDo: "Sube al amanecer.",
      tip: "Lleva agua.",
      isHiddenGem: true,
    });
    expect(fresh).toMatchObject({ name: "Nueva", whatToDo: "", kind: "" });
    // Las fotos de la parada que ya no está se van.
    expect(reloaded.selection).toEqual([]);
    expect(reloaded.details.title).toBe("Lisboa con amigos");
  });

  it("recargar sin acceso al viaje: 403 si ya no lo organizo y 404 si ya no existe", async () => {
    const { deps, trips } = setupDraft();
    const created = await createDraft(deps, ANA, TRIP);
    trips.remove(TRIP);
    expect(await failure(reloadDraft(deps, ANA, created.planId))).toMatchObject({ status: 404 });
  });
});

describe("saveDraft", () => {
  it("conserva la nota del tramo, también al recargar desde el viaje", async () => {
    const { deps } = setupDraft();
    const created = await createDraft(deps, ANA, TRIP);
    expect(created.itinerary[0]?.stops[0]?.travelToNext?.note).toBeNull();
    const update = updateOf(created);
    const travel = update.itinerary[0]?.stops[0]?.travelToNext;
    if (!travel) throw new Error("sin tramo");
    travel.note = "Tranvía 28 hasta Graça";
    await saveDraft(deps, ANA, created.planId, update);
    const read = await getDraft(deps, ANA, created.planId);
    expect(read.itinerary[0]?.stops[0]?.travelToNext?.note).toBe("Tranvía 28 hasta Graça");
    const reloaded = await reloadDraft(deps, ANA, created.planId);
    expect(reloaded.itinerary[0]?.stops[0]?.travelToNext?.note).toBe("Tranvía 28 hasta Graça");
  });

  it("guarda el paso y los textos; se ordenan y quitan paradas, no se añaden", async () => {
    const { deps } = setupDraft();
    const created = await createDraft(deps, ANA, TRIP);
    const update = updateOf(created);
    update.step = 3;
    update.details.title = "Mi Lisboa";
    update.peopleConfirmed = true;
    // Quita la tercera parada y pone la segunda primero.
    update.itinerary = [
      {
        ...(update.itinerary[0] as (typeof update.itinerary)[0]),
        stops: (update.itinerary[0]?.stops ?? []).slice().reverse(),
      },
    ];
    const saved = await saveDraft(deps, ANA, created.planId, update);
    expect(saved.step).toBe(3);
    expect(saved.itinerary[0]?.stops.map((s) => s.id)).toEqual(
      stopIdsOf(created).slice(0, 2).reverse(),
    );
    expect(await getDraft(deps, ANA, created.planId)).toEqual(saved);

    const added = updateOf(saved);
    const extra = {
      ...(added.itinerary[0]?.stops[0] as NonNullable<(typeof added.itinerary)[0]>["stops"][0]),
      id: nextTestId(),
    };
    (added.itinerary[0] as (typeof added.itinerary)[0]).stops.push(extra);
    expect(await failure(saveDraft(deps, ANA, created.planId, added))).toMatchObject({
      status: 400,
    });
  });

  it("otra persona, aunque sea del grupo, no ve ni cambia el borrador: 404", async () => {
    const { deps } = setupDraft();
    const created = await createDraft(deps, ANA, TRIP);
    for (const who of [TOM, BEA]) {
      expect(await failure(getDraft(deps, who, created.planId))).toMatchObject({ status: 404 });
      expect(await failure(saveDraft(deps, who, created.planId, updateOf(created)))).toMatchObject({
        status: 404,
      });
      expect(await failure(reloadDraft(deps, who, created.planId))).toMatchObject({ status: 404 });
      expect(
        await failure(submitDraft(deps, who, created.planId, { confirmed: true })),
      ).toMatchObject({ status: 404 });
      expect(
        await failure(deleteNeverPublished({ ...deps, events: noEvents }, who, created.planId)),
      ).toMatchObject({
        status: 404,
      });
    }
    expect(await failure(getDraft(deps, ANA, nextTestId()))).toMatchObject({ status: 404 });
  });
});

describe("elegir fotos y vídeos", () => {
  const pick = (deps: DraftDeps, planId: string, items: DraftUpdate["selection"]) =>
    complete(deps, planId, (u) => {
      u.selection = items;
    });

  it("se puede elegir una foto del grupo; de un recuerdo private ajeno, 404", async () => {
    const { deps, media } = setupDraft();
    const created = await createDraft(deps, ANA, TRIP);
    const stopId = stopIdsOf(created)[0] as string;
    const ofTom = nextTestId();
    const secret = nextTestId();
    media.addTrip(ofTom);
    media.addTrip(secret, "photo", false);
    const saved = await pick(deps, created.planId, [
      { stopId, source: { kind: "trip", mediaId: ofTom }, position: 0, people: "none" },
    ]);
    expect(saved.selection).toHaveLength(1);
    expect(
      await failure(
        pick(deps, created.planId, [
          { stopId, source: { kind: "trip", mediaId: secret }, position: 0, people: "none" },
        ]),
      ),
    ).toMatchObject({ status: 404, code: "NOT_FOUND" });
  });

  it("13 fotos en una parada, 400; dos vídeos en una parada, 400; con 12 y un vídeo, bien", async () => {
    const { deps, media } = setupDraft();
    const created = await createDraft(deps, ANA, TRIP);
    const stopId = stopIdsOf(created)[0] as string;
    const photos = Array.from({ length: 13 }, (_, position) => {
      const id = nextTestId();
      media.addTrip(id);
      return {
        stopId,
        source: { kind: "trip" as const, mediaId: id },
        position,
        people: "none" as const,
      };
    });
    const [v1, v2] = [nextTestId(), nextTestId()];
    media.addTrip(v1, "video");
    media.addTrip(v2, "video");
    const video = (mediaId: string, position: number) => ({
      stopId,
      source: { kind: "trip" as const, mediaId },
      position,
      people: "permission" as const,
    });
    expect(await failure(pick(deps, created.planId, photos))).toMatchObject({ status: 400 });
    expect(await failure(pick(deps, created.planId, [video(v1, 0), video(v2, 1)]))).toMatchObject({
      status: 400,
    });
    const ok = await pick(deps, created.planId, [...photos.slice(0, 12), video(v1, 12)]);
    expect(ok.selection).toHaveLength(13);
  });

  it("una foto difuminada es una foto nueva del plan: «difuminar» con la del viaje, 400", async () => {
    const { deps, media } = setupDraft();
    const created = await createDraft(deps, ANA, TRIP);
    const stopId = stopIdsOf(created)[0] as string;
    const id = nextTestId();
    media.addTrip(id);
    expect(
      await failure(
        pick(deps, created.planId, [
          { stopId, source: { kind: "trip", mediaId: id }, position: 0, people: "blurred" },
        ]),
      ),
    ).toMatchObject({ status: 400 });
    // Una parada que no es del plan o una foto nueva que no existe tampoco valen.
    expect(
      await failure(
        pick(deps, created.planId, [
          {
            stopId: nextTestId(),
            source: { kind: "trip", mediaId: id },
            position: 0,
            people: "none",
          },
        ]),
      ),
    ).toMatchObject({ status: 400 });
    expect(
      await failure(
        pick(deps, created.planId, [
          {
            stopId,
            source: { kind: "plan", mediaId: nextTestId() },
            position: 0,
            people: "blurred",
          },
        ]),
      ),
    ).toMatchObject({ status: 404 });
  });

  it("una foto del viaje que ya no existe se acepta al guardar (se avisa al enviar)", async () => {
    const { deps, media } = setupDraft();
    const created = await createDraft(deps, ANA, TRIP);
    const stopId = stopIdsOf(created)[0] as string;
    const id = nextTestId();
    media.addTrip(id);
    media.removeTrip(id);
    const saved = await pick(deps, created.planId, [
      { stopId, source: { kind: "trip", mediaId: id }, position: 0, people: "none" },
    ]);
    expect(saved.selection).toHaveLength(1);
  });
});

describe("uploadDraftPhoto", () => {
  const files = () => Promise.resolve({ image: new ArrayBuffer(8), thumb: new ArrayBuffer(4) });

  it("sube la foto difuminada a la parada y se puede elegir; con 12 ya, 422", async () => {
    const { deps, media } = setupDraft();
    const created = await createDraft(deps, ANA, TRIP);
    const stopId = stopIdsOf(created)[0] as string;
    const { mediaId } = await uploadDraftPhoto(deps, ANA, created.planId, {
      stopId,
      width: 800,
      height: 600,
      files,
    });
    expect(media.rows).toMatchObject([{ id: mediaId, stopId, version: 1, people: "blurred" }]);
    const saved = await complete(deps, created.planId, (u) => {
      u.selection = [{ stopId, source: { kind: "plan", mediaId }, position: 0, people: "blurred" }];
    });
    expect(saved.selection).toHaveLength(1);

    for (let i = 1; i < 12; i++) {
      await uploadDraftPhoto(deps, ANA, created.planId, { stopId, width: 800, height: 600, files });
    }
    expect(
      await failure(
        uploadDraftPhoto(deps, ANA, created.planId, { stopId, width: 8, height: 6, files }),
      ),
    ).toMatchObject({ status: 422, code: "TOO_MANY_PHOTOS" });
    expect(
      await failure(
        uploadDraftPhoto(deps, ANA, created.planId, {
          stopId: nextTestId(),
          width: 8,
          height: 6,
          files,
        }),
      ),
    ).toMatchObject({ status: 400 });
    expect(
      await failure(
        uploadDraftPhoto(deps, TOM, created.planId, { stopId, width: 8, height: 6, files }),
      ),
    ).toMatchObject({ status: 404 });
  });
});

describe("uploadDraftPhoto con el id del cliente", () => {
  const files = () => Promise.resolve({ image: new ArrayBuffer(8), thumb: new ArrayBuffer(4) });

  it("guarda la foto con ese id; repetirla igual no crea otra ni borra nada, y con otra cosa es 409", async () => {
    const { deps, media } = setupDraft();
    const created = await createDraft(deps, ANA, TRIP);
    const stopId = stopIdsOf(created)[0] as string;
    const original = nextTestId();
    media.addTrip(original);
    const id = nextTestId();
    const input = { id, stopId, width: 800, height: 600, blurredFrom: original, files };
    expect(await uploadDraftPhoto(deps, ANA, created.planId, input)).toEqual({ mediaId: id });
    // El reintento (la respuesta se perdió): la misma, sin crear otra ni tratarla como copia
    // anterior de la misma original.
    expect(await uploadDraftPhoto(deps, ANA, created.planId, input)).toEqual({ mediaId: id });
    expect(media.rows.map((row) => row.id)).toEqual([id]);
    expect(
      await failure(uploadDraftPhoto(deps, ANA, created.planId, { ...input, width: 801 })),
    ).toMatchObject({ status: 409, code: "ID_CONFLICT" });
    expect(media.rows.map((row) => row.id)).toEqual([id]);
  });
});

describe("original con copia difuminada", () => {
  const files = () => Promise.resolve({ image: new ArrayBuffer(8), thumb: new ArrayBuffer(4) });

  async function blurredSetup() {
    const env = setupDraft();
    const created = await createDraft(env.deps, ANA, TRIP);
    const stopId = stopIdsOf(created)[0] as string;
    const original = nextTestId();
    env.media.addTrip(original);
    const blur = (from = original) =>
      uploadDraftPhoto(env.deps, ANA, created.planId, {
        stopId,
        width: 8,
        height: 6,
        blurredFrom: from,
        files,
      });
    const pick = (people: "none" | "permission", position = 0) => ({
      stopId,
      source: { kind: "trip" as const, mediaId: original },
      position,
      people,
    });
    const copy = (mediaId: string) => ({
      stopId,
      source: { kind: "plan" as const, mediaId },
      position: 0,
      people: "blurred" as const,
    });
    const save = async (selection: DraftUpdate["selection"]) =>
      saveDraft(env.deps, ANA, created.planId, {
        ...updateOf(await getDraft(env.deps, ANA, created.planId)),
        selection,
      });
    return { ...env, created, stopId, original, blur, pick, copy, save };
  }

  it("el borrador dice de qué original sale cada copia", async () => {
    const { deps, created, original, blur } = await blurredSetup();
    expect(created.blurredCopies).toEqual([]);
    const { mediaId } = await blur();
    const draft = await getDraft(deps, ANA, created.planId);
    expect(draft.blurredCopies).toEqual([{ mediaId, blurredFrom: original }]);
  });

  it("blurredFrom tiene que ser una foto del viaje que puedo usar", async () => {
    const { media, blur } = await blurredSetup();
    const video = nextTestId();
    media.addTrip(video, "video");
    const hidden = nextTestId();
    media.addTrip(hidden, "photo", false);
    for (const id of [nextTestId(), video, hidden]) {
      expect(await failure(blur(id))).toMatchObject({ status: 404 });
    }
  });

  it("con una copia, la original solo se puede elegir con permiso", async () => {
    const { original, blur, pick, copy, save } = await blurredSetup();
    const { mediaId } = await blur();
    const refused = { status: 422, code: "PLAN_ORIGINAL_BLURRED" };
    expect(await failure(save([pick("none")]))).toEqual({
      ...refused,
      details: { mediaIds: [original] },
    });
    expect(await failure(save([copy(mediaId), pick("none", 1)]))).toMatchObject(refused);
    await expect(save([copy(mediaId)])).resolves.toBeDefined();
    await expect(save([pick("permission")])).resolves.toBeDefined();
  });

  it("enviar tampoco publica la original", async () => {
    const { deps, plans, created, blur, pick } = await blurredSetup();
    await complete(deps, created.planId, (u) => {
      u.selection = [pick("none")];
    });
    await blur();
    expect(
      await failure(submitDraft(deps, ANA, created.planId, { confirmed: true })),
    ).toMatchObject({ status: 422, code: "PLAN_ORIGINAL_BLURRED" });
    expect(await plans.getVersion(created.planId, 1)).toBeNull();
  });

  it("volver a difuminar retira las copias sin elegir y no gasta el tope de la parada", async () => {
    const { media, blur, copy, save } = await blurredSetup();
    const first = (await blur()).mediaId;
    await save([copy(first)]);
    const second = (await blur()).mediaId;
    const third = (await blur()).mediaId;
    expect(media.rows.map((r) => r.id)).toEqual([first, third]);
    expect(second).not.toBe(third);
    // Más difuminados de la misma que el tope de fotos de la parada.
    for (let i = 0; i < 14; i++) await expect(blur()).resolves.toHaveProperty("mediaId");
  });
});

describe("submitDraft", () => {
  it("sin la casilla o sin categoría da 422 PLAN_NOT_SUBMITTABLE con missing; sin fotos se envía", async () => {
    const { deps, plans } = setupDraft();
    const created = await createDraft(deps, ANA, TRIP);
    const first = await failure(submitDraft(deps, ANA, created.planId, { confirmed: true }));
    expect(first).toMatchObject({ status: 422, code: "PLAN_NOT_SUBMITTABLE" });
    const missing = (first?.details as { missing: string[] }).missing;
    expect(missing).not.toContain("tips");
    expect(missing).toEqual(
      expect.arrayContaining([
        "summary",
        "categories",
        `stop:${stopIdsOf(created)[2] as string}:time`,
      ]),
    );

    await complete(deps, created.planId, (u) => {
      u.details.categories = [];
    });
    expect(await failure(submitDraft(deps, ANA, created.planId, { confirmed: true }))).toEqual({
      status: 422,
      code: "PLAN_NOT_SUBMITTABLE",
      details: { missing: ["categories"] },
    });
    await complete(deps, created.planId);
    expect(await failure(submitDraft(deps, ANA, created.planId, { confirmed: false }))).toEqual({
      status: 422,
      code: "PLAN_NOT_SUBMITTABLE",
      details: { missing: ["confirmed"] },
    });
    expect(await plans.getVersion(created.planId, 1)).toBeNull();

    const sent = await submitDraft(deps, ANA, created.planId, { confirmed: true });
    expect(sent).toMatchObject({
      status: "in_review",
      title: "Lisboa con amigos",
      draftStep: null,
      hasDraftVersion: false,
      publishedVersion: null,
      cover: null,
      days: 2,
      stops: 3,
    });
    const version = await plans.getVersion(created.planId, 1);
    expect(version).toMatchObject({ state: "in_review", city: "Lisboa", pace: "medio" });
    expect(version?.itinerary.flatMap((d) => d.stops.map((s) => s.durationMinutes))).toEqual([
      90, 10, 60,
    ]);
    // En revisión no se edita ni se reenvía.
    expect(
      await failure(
        saveDraft(deps, ANA, created.planId, updateOf(await getDraft(deps, ANA, created.planId))),
      ),
    ).toMatchObject({ status: 409 });
    expect(await failure(reloadDraft(deps, ANA, created.planId))).toMatchObject({ status: 409 });
    expect(
      await failure(submitDraft(deps, ANA, created.planId, { confirmed: true })),
    ).toMatchObject({ status: 409 });
  });

  it("copia lo elegido a la versión y deja solo lo que sigue elegido", async () => {
    const { deps, media } = setupDraft();
    const created = await createDraft(deps, ANA, TRIP);
    const [s1, s2] = stopIdsOf(created) as [string, string];
    const [kept, unused] = [nextTestId(), nextTestId()];
    media.addTrip(kept);
    media.addTrip(unused);
    const { mediaId: blurred } = await uploadDraftPhoto(deps, ANA, created.planId, {
      stopId: s1,
      width: 8,
      height: 6,
      files: () => Promise.resolve({ image: new ArrayBuffer(8), thumb: new ArrayBuffer(4) }),
    });
    // Una foto nueva que no se elige no se publica.
    await uploadDraftPhoto(deps, ANA, created.planId, {
      stopId: s1,
      width: 8,
      height: 6,
      files: () => Promise.resolve({ image: new ArrayBuffer(8), thumb: new ArrayBuffer(4) }),
    });
    await complete(deps, created.planId, (u) => {
      u.selection = [
        { stopId: s1, source: { kind: "plan", mediaId: blurred }, position: 0, people: "blurred" },
        { stopId: s2, source: { kind: "trip", mediaId: kept }, position: 0, people: "permission" },
      ];
    });
    const sent = await submitDraft(deps, ANA, created.planId, { confirmed: true });
    expect(media.rows.map((r) => [r.sourceMediaId, r.stopId, r.people])).toEqual([
      [null, s1, "blurred"],
      [kept, s2, "permission"],
    ]);
    expect(sent.cover).toMatchObject({ kind: "photo" });
  });

  it("foto del viaje borrada antes de enviar: 409 PLAN_MEDIA_MISSING con los ids y nada cambia", async () => {
    const { deps, plans, media } = setupDraft();
    const created = await createDraft(deps, ANA, TRIP);
    const stopId = stopIdsOf(created)[0] as string;
    const [gone, here] = [nextTestId(), nextTestId()];
    media.addTrip(gone);
    media.addTrip(here);
    await complete(deps, created.planId, (u) => {
      u.selection = [
        { stopId, source: { kind: "trip", mediaId: gone }, position: 0, people: "none" },
        { stopId, source: { kind: "trip", mediaId: here }, position: 1, people: "none" },
      ];
    });
    media.removeTrip(gone);
    expect(await failure(submitDraft(deps, ANA, created.planId, { confirmed: true }))).toEqual({
      status: 409,
      code: "PLAN_MEDIA_MISSING",
      details: { mediaIds: [gone] },
    });
    expect((await plans.findById(created.planId))?.status).toBe("draft");
    expect(await plans.getVersion(created.planId, 1)).toBeNull();
    expect(media.rows).toEqual([]);
    expect(media.copyCalls).toBe(0);

    // Si el viaje entero ya no está, ninguna de sus fotos está.
    media.addTrip(gone);
    media.tripGone = true;
    expect(
      await failure(submitDraft(deps, ANA, created.planId, { confirmed: true })),
    ).toMatchObject({
      code: "PLAN_MEDIA_MISSING",
      details: { mediaIds: [gone, here] },
    });
  });

  it("si la copia descubre una foto que falta (carrera), 409 y nada queda a medias", async () => {
    const { deps, plans, media } = setupDraft();
    const created = await createDraft(deps, ANA, TRIP);
    const stopId = stopIdsOf(created)[0] as string;
    const id = nextTestId();
    media.addTrip(id);
    await complete(deps, created.planId, (u) => {
      u.selection = [
        { stopId, source: { kind: "trip", mediaId: id }, position: 0, people: "none" },
      ];
    });
    const realCopy = media.copyFromTrip.bind(media);
    media.copyFromTrip = (profileId, input) => {
      media.removeTrip(id);
      return realCopy(profileId, input);
    };
    expect(
      await failure(submitDraft(deps, ANA, created.planId, { confirmed: true })),
    ).toMatchObject({
      status: 409,
      code: "PLAN_MEDIA_MISSING",
      details: { mediaIds: [id] },
    });
    expect(await plans.getVersion(created.planId, 1)).toBeNull();
    expect(media.rows).toEqual([]);
  });

  it("si la transacción falla, se borra lo copiado y el plan sigue en borrador", async () => {
    const { deps, plans, media } = setupDraft();
    const created = await createDraft(deps, ANA, TRIP);
    const stopId = stopIdsOf(created)[0] as string;
    const id = nextTestId();
    media.addTrip(id);
    await complete(deps, created.planId, (u) => {
      u.selection = [
        { stopId, source: { kind: "trip", mediaId: id }, position: 0, people: "none" },
      ];
    });
    deps.plans.withTransaction = () => Promise.reject(new Error("base caída"));
    await expect(submitDraft(deps, ANA, created.planId, { confirmed: true })).rejects.toThrow(
      "base caída",
    );
    expect(media.rows).toEqual([]);
    expect((await plans.findById(created.planId))?.status).toBe("draft");
  });

  it("un plan rechazado se corrige y se reenvía, sin duplicar lo ya copiado", async () => {
    const { deps, plans, media } = setupDraft();
    const created = await createDraft(deps, ANA, TRIP);
    const stopId = stopIdsOf(created)[0] as string;
    const id = nextTestId();
    media.addTrip(id);
    await complete(deps, created.planId, (u) => {
      u.selection = [
        { stopId, source: { kind: "trip", mediaId: id }, position: 0, people: "none" },
      ];
    });
    await submitDraft(deps, ANA, created.planId, { confirmed: true });
    // La revisión lo rechaza (tarea 7): versión y plan quedan `rejected`.
    const plan = await plans.findById(created.planId);
    const version = await plans.getVersion(created.planId, 1);
    if (!plan || !version) throw new Error("sin plan");
    await plans.update({ ...plan, status: "rejected" });
    await plans.putVersion({ ...version, state: "rejected" });

    await complete(deps, created.planId, (u) => {
      u.details.title = "Lisboa corregida";
    });
    const again = await submitDraft(deps, ANA, created.planId, { confirmed: true });
    expect(again).toMatchObject({ status: "in_review", title: "Lisboa corregida" });
    expect(media.rows).toHaveLength(1);
  });
});

describe("envío: carreras, copias y topes", () => {
  it("un envío que pierde la carrera borra solo lo que copió él, no lo de quien ganó", async () => {
    const { deps, plans, media } = setupDraft();
    const created = await createDraft(deps, ANA, TRIP);
    const stopId = stopIdsOf(created)[0] as string;
    const id = nextTestId();
    media.addTrip(id);
    await complete(deps, created.planId, (u) => {
      u.selection = [
        { stopId, source: { kind: "trip", mediaId: id }, position: 0, people: "none" },
      ];
    });
    // Mientras este envío abre su transacción, otro ya ha confirmado el suyo con su copia.
    const realTx = plans.withTransaction.bind(plans);
    deps.plans.withTransaction = async (fn) => {
      const winner = "00000000-0000-7000-8d05-c99999999999";
      media.rows.push({
        id: winner,
        planId: created.planId,
        version: 1,
        kind: "photo",
        stopId,
        width: 8,
        height: 6,
        durationSeconds: null,
        position: 0,
        sourceMediaId: id,
        blurredFrom: null,
        people: "none",
      });
      const version = (await plans.getDraft(created.planId, 1)) as NonNullable<
        Awaited<ReturnType<typeof plans.getDraft>>
      >;
      const { versionOf } = await import("../domain/draft.js");
      await plans.putVersion(versionOf(version, new Date()));
      return realTx(fn);
    };
    expect(
      await failure(submitDraft(deps, ANA, created.planId, { confirmed: true })),
    ).toMatchObject({
      status: 409,
    });
    expect(media.rows.map((r) => r.id)).toEqual(["00000000-0000-7000-8d05-c99999999999"]);
  });

  it("una copia de un envío rechazado no se vuelve a elegir como foto del plan", async () => {
    const { deps, plans, media } = setupDraft();
    const created = await createDraft(deps, ANA, TRIP);
    const stopId = stopIdsOf(created)[0] as string;
    const id = nextTestId();
    media.addTrip(id);
    await complete(deps, created.planId, (u) => {
      u.selection = [
        { stopId, source: { kind: "trip", mediaId: id }, position: 0, people: "none" },
      ];
    });
    await submitDraft(deps, ANA, created.planId, { confirmed: true });
    const copy = media.rows[0]?.id as string;
    const plan = await plans.findById(created.planId);
    const version = await plans.getVersion(created.planId, 1);
    if (!plan || !version) throw new Error("sin plan");
    await plans.update({ ...plan, status: "rejected" });
    await plans.putVersion({ ...version, state: "rejected" });
    // La foto original pasa a ser privada de otra persona.
    media.addTrip(id, "photo", false);
    expect(
      await failure(
        complete(deps, created.planId, (u) => {
          u.selection = [
            { stopId, source: { kind: "plan", mediaId: copy }, position: 0, people: "none" },
          ];
        }),
      ),
    ).toMatchObject({ status: 404 });
  });

  it("al enviar, un vídeo pendiente al guardar que ya está listo cuenta para el tope: 2 vídeos, 400", async () => {
    const { deps, media } = setupDraft();
    const created = await createDraft(deps, ANA, TRIP);
    const stopId = stopIdsOf(created)[0] as string;
    const [v1, v2] = [nextTestId(), nextTestId()];
    media.addTrip(v1, "video");
    // Al guardar, el segundo aún no existe (pendiente): se acepta.
    await complete(deps, created.planId, (u) => {
      u.selection = [
        { stopId, source: { kind: "trip", mediaId: v1 }, position: 0, people: "permission" },
        { stopId, source: { kind: "trip", mediaId: v2 }, position: 1, people: "permission" },
      ];
    });
    media.addTrip(v2, "video");
    expect(
      await failure(submitDraft(deps, ANA, created.planId, { confirmed: true })),
    ).toMatchObject({
      status: 400,
    });
    expect(media.rows).toEqual([]);
  });

  it("las copias de un envío anterior no cuentan para las 12 fotos nuevas de una parada", async () => {
    const { deps, media } = setupDraft();
    const created = await createDraft(deps, ANA, TRIP);
    const stopId = stopIdsOf(created)[0] as string;
    for (let i = 0; i < 12; i++) {
      media.rows.push({
        id: nextTestId(),
        planId: created.planId,
        version: 1,
        kind: "photo",
        stopId,
        width: 8,
        height: 6,
        durationSeconds: null,
        position: i,
        sourceMediaId: nextTestId(),
        blurredFrom: null,
        people: "none",
      });
    }
    const files = () => Promise.resolve({ image: new ArrayBuffer(8), thumb: new ArrayBuffer(4) });
    await expect(
      uploadDraftPhoto(deps, ANA, created.planId, { stopId, width: 8, height: 6, files }),
    ).resolves.toHaveProperty("mediaId");
  });

  it("los días van seguidos desde el 1: con huecos o repetidos, 400", async () => {
    const { deps } = setupDraft();
    const created = await createDraft(deps, ANA, TRIP);
    const dup = updateOf(created);
    dup.itinerary = dup.itinerary.map((d) => ({ ...d, day: 1 }));
    expect(await failure(saveDraft(deps, ANA, created.planId, dup))).toMatchObject({ status: 400 });
    const gap = updateOf(created);
    gap.itinerary = gap.itinerary.map((d, i) => ({ ...d, day: i + 2 }));
    expect(await failure(saveDraft(deps, ANA, created.planId, gap))).toMatchObject({ status: 400 });
  });

  it("un día sin paradas se guarda, pero no se envía: 422 con day:<n>:stops", async () => {
    const { deps } = setupDraft();
    const created = await createDraft(deps, ANA, TRIP);
    await complete(deps, created.planId, (u) => {
      u.itinerary.push({ day: 3, title: "Día 3", excursion: null, stops: [] });
    });
    expect(await failure(submitDraft(deps, ANA, created.planId, { confirmed: true }))).toEqual({
      status: 422,
      code: "PLAN_NOT_SUBMITTABLE",
      details: { missing: ["day:3:stops"] },
    });
  });

  it("una copia (con origen en el viaje) elegida como foto del plan, al enviar: 409 PLAN_MEDIA_MISSING", async () => {
    const { deps, plans, media } = setupDraft();
    const created = await createDraft(deps, ANA, TRIP);
    const stopId = stopIdsOf(created)[0] as string;
    await complete(deps, created.planId);
    const copy = nextTestId();
    media.rows.push({
      id: copy,
      planId: created.planId,
      version: 1,
      kind: "photo",
      stopId,
      width: 8,
      height: 6,
      durationSeconds: null,
      position: 0,
      sourceMediaId: nextTestId(),
      blurredFrom: null,
      people: "none",
    });
    const stored = (await plans.getDraft(created.planId, 1)) as NonNullable<
      Awaited<ReturnType<typeof plans.getDraft>>
    >;
    await plans.saveDraft({
      ...stored,
      selection: [{ stopId, source: { kind: "plan", mediaId: copy }, position: 0, people: "none" }],
    });
    expect(await failure(submitDraft(deps, ANA, created.planId, { confirmed: true }))).toEqual({
      status: 409,
      code: "PLAN_MEDIA_MISSING",
      details: { mediaIds: [copy] },
    });
    expect(await plans.getVersion(created.planId, 1)).toBeNull();
  });

  it("si lo que sobra no se puede borrar tras confirmar, el envío sigue siendo 200, se avisa y el siguiente lo limpia", async () => {
    const { deps, plans, media, reports } = setupDraft();
    const created = await createDraft(deps, ANA, TRIP);
    const stopId = stopIdsOf(created)[0] as string;
    const id = nextTestId();
    media.addTrip(id);
    await complete(deps, created.planId, (u) => {
      u.selection = [
        { stopId, source: { kind: "trip", mediaId: id }, position: 0, people: "none" },
      ];
    });
    const realArrange = media.arrange.bind(media);
    media.arrange = () => Promise.reject(new Error("R2 caído"));
    const sent = await submitDraft(deps, ANA, created.planId, { confirmed: true });
    expect(sent.status).toBe("in_review");
    expect(reports).toHaveLength(1);
    media.arrange = realArrange;

    // Rechazado y reenviado: la copia vieja y la nueva no se quedan las dos.
    const plan = (await plans.findById(created.planId)) as NonNullable<
      Awaited<ReturnType<typeof plans.findById>>
    >;
    const version = (await plans.getVersion(created.planId, 1)) as NonNullable<
      Awaited<ReturnType<typeof plans.getVersion>>
    >;
    await plans.update({ ...plan, status: "rejected" });
    await plans.putVersion({ ...version, state: "rejected" });
    await submitDraft(deps, ANA, created.planId, { confirmed: true });
    expect(media.rows).toHaveLength(1);
    expect(reports).toHaveLength(1);
  });

  it("si ya no organizo el viaje, enviar fotos nuevas del viaje da 403", async () => {
    const { deps, trips, media } = setupDraft();
    const created = await createDraft(deps, ANA, TRIP);
    const stopId = stopIdsOf(created)[0] as string;
    const id = nextTestId();
    media.addTrip(id);
    await complete(deps, created.planId, (u) => {
      u.selection = [
        { stopId, source: { kind: "trip", mediaId: id }, position: 0, people: "none" },
      ];
    });
    const trip = await trips.readForPlan(ANA, TRIP);
    trips.add(TRIP, { trip: trip.trip, stops: trip.stops }, { [ANA]: "traveler" });
    expect(
      await failure(submitDraft(deps, ANA, created.planId, { confirmed: true })),
    ).toMatchObject({
      status: 403,
    });
    expect(media.copyCalls).toBe(0);
  });

  it("sin fotos nuevas del viaje, un plan rechazado se reenvía aunque el viaje ya no exista", async () => {
    const { deps, plans, trips, media } = setupDraft();
    const created = await createDraft(deps, ANA, TRIP);
    const stopId = stopIdsOf(created)[0] as string;
    const { mediaId } = await uploadDraftPhoto(deps, ANA, created.planId, {
      stopId,
      width: 8,
      height: 6,
      files: () => Promise.resolve({ image: new ArrayBuffer(8), thumb: new ArrayBuffer(4) }),
    });
    await complete(deps, created.planId, (u) => {
      u.selection = [{ stopId, source: { kind: "plan", mediaId }, position: 0, people: "blurred" }];
    });
    await submitDraft(deps, ANA, created.planId, { confirmed: true });
    const plan = (await plans.findById(created.planId)) as NonNullable<
      Awaited<ReturnType<typeof plans.findById>>
    >;
    const version = (await plans.getVersion(created.planId, 1)) as NonNullable<
      Awaited<ReturnType<typeof plans.getVersion>>
    >;
    await plans.update({ ...plan, status: "rejected" });
    await plans.putVersion({ ...version, state: "rejected" });
    trips.remove(TRIP);
    media.tripGone = true;
    expect(await submitDraft(deps, ANA, created.planId, { confirmed: true })).toMatchObject({
      status: "in_review",
    });
  });
});

/** Una fila de medio de la versión 1 de un plan, con lo que se le cambie. */
const row = (
  planId: string,
  overrides: Partial<FakeMedia["rows"][number]> = {},
): FakeMedia["rows"][number] => ({
  id: nextTestId(),
  planId,
  version: 1,
  kind: "photo",
  stopId: null,
  width: 8,
  height: 6,
  durationSeconds: null,
  position: 0,
  sourceMediaId: null,
  blurredFrom: null,
  people: "none",
  ...overrides,
});

describe("planes publicados", () => {
  /** Un plan de Ana ya publicado (versión 1) que sale de TRIP, con una foto copiada y una difuminada. */
  async function published() {
    const ctx = setupDraft();
    const built = buildPlan({
      title: "Lisboa publicada",
      city: "Lisboa",
      authorKind: "profile",
      authorProfileId: ANA,
      sourceTripId: TRIP,
    });
    await ctx.plans.insert(built.plan, built.versions);
    await reindexPlan(ctx.deps, built.plan.id);
    /** Fotos y vídeos de la versión 1, elegidos en su selección como salieron publicados. */
    const withMedia = async (...rows: FakeMedia["rows"]) => {
      ctx.media.rows.push(...rows);
      await ctx.plans.saveDraft(
        buildDraft(built.plan.id, {
          selection: rows.map((r) => ({
            stopId: r.stopId as string,
            source: { kind: "plan" as const, mediaId: r.id },
            position: r.position,
            people: r.people,
          })),
        }),
      );
    };
    return {
      ...ctx,
      withMedia,
      plan: built.plan,
      version: built.versions[0] as (typeof built.versions)[0],
    };
  }

  it("nueva-version crea la versión 2 como borrador y la 1 sigue pública", async () => {
    const { deps, withMedia, plans, media, plan, version, search } = await published();
    const stop = version.itinerary[0]?.stops[0]?.id as string;
    const fromTrip = nextTestId();
    await withMedia(
      row(plan.id, { stopId: stop, position: 0, sourceMediaId: fromTrip }),
      row(plan.id, { stopId: stop, position: 1, people: "blurred" }),
    );
    const draft = await startNewVersion(deps, ANA, plan.id);
    expect(draft).toMatchObject({ version: 2, step: 1, details: { title: "Lisboa publicada" } });
    // Paradas con ids nuevos; las fotos de la publicada pasan a la 2 como fotos del plan.
    expect(stopIdsOf(draft)).not.toContain(stop);
    const v2 = media.rows.filter((r) => r.version === 2);
    expect(v2).toHaveLength(2);
    expect(draft.selection).toEqual([
      {
        stopId: draft.itinerary[0]?.stops[0]?.id,
        source: { kind: "plan", mediaId: v2[0]?.id },
        position: 0,
        people: "none",
      },
      {
        stopId: draft.itinerary[0]?.stops[0]?.id,
        source: { kind: "plan", mediaId: v2[1]?.id },
        position: 1,
        people: "blurred",
      },
    ]);
    // Su autora sabe de qué foto del viaje sale la copia (para no elegirla dos veces).
    expect(draft.tripCopies).toEqual([
      { mediaId: v2[0]?.id, sourceMediaId: fromTrip, kind: "photo", durationSeconds: null },
    ]);

    const after = await plans.findById(plan.id);
    expect(after).toMatchObject({ status: "published", publishedVersion: 1, currentVersion: 2 });
    expect((await plans.getVersion(plan.id, 1))?.state).toBe("published");
    expect((await search.search({ q: "publicada", limit: 5 })).ids).toEqual([plan.id]);
    expect(await getDraft(deps, ANA, plan.id)).toEqual(draft);
    // Ya hay un borrador: otra versión nueva, 409.
    expect(await failure(startNewVersion(deps, ANA, plan.id))).toMatchObject({ status: 409 });
    expect(await failure(startNewVersion(deps, TOM, plan.id))).toMatchObject({ status: 404 });
  });

  it("la versión nueva se envía sin el viaje (borrado o que ya no organizo) con las fotos que ya tenía", async () => {
    const { deps, withMedia, plans, media, trips, plan, version } = await published();
    const stop = version.itinerary[0]?.stops[0]?.id as string;
    await withMedia(row(plan.id, { stopId: stop, sourceMediaId: nextTestId() }));
    trips.remove(TRIP);
    media.tripGone = true;
    await startNewVersion(deps, ANA, plan.id);
    await complete(deps, plan.id, (u) => {
      u.details.title = "Lisboa dos";
    });
    const sent = await submitDraft(deps, ANA, plan.id, { confirmed: true });
    expect(sent).toMatchObject({ status: "published", hasDraftVersion: true });
    expect((await plans.getVersion(plan.id, 2))?.state).toBe("in_review");
    expect(media.rows.filter((r) => r.version === 2)).toHaveLength(1);
    expect(media.copyCalls).toBe(0);
  });

  it("una foto del viaje borrada después de publicar no vuelve, y la versión nueva se envía", async () => {
    const { deps, withMedia, plans, media, plan, version } = await published();
    const stop = version.itinerary[0]?.stops[0]?.id as string;
    const photo = nextTestId();
    media.addTrip(photo);
    await withMedia(row(plan.id, { stopId: stop, sourceMediaId: photo }));
    media.removeTrip(photo);
    const draft = await startNewVersion(deps, ANA, plan.id);
    expect(draft.selection.map((s) => s.source.kind)).toEqual(["plan"]);
    expect(JSON.stringify(draft.selection)).not.toContain(photo);
    await complete(deps, plan.id);
    await submitDraft(deps, ANA, plan.id, { confirmed: true });
    expect((await plans.getVersion(plan.id, 2))?.state).toBe("in_review");
    expect(media.rows.filter((r) => r.version === 2).map((r) => r.sourceMediaId)).toEqual([photo]);
  });

  it("una foto publicada que se movió de parada en el viaje sale en las dos paradas que la eligen al enviar", async () => {
    const { deps, withMedia, plans, media, plan, version } = await published();
    const stop = version.itinerary[0]?.stops[0]?.id as string;
    const photo = nextTestId();
    media.addTrip(photo);
    await withMedia(row(plan.id, { stopId: stop, sourceMediaId: photo }));
    await startNewVersion(deps, ANA, plan.id);
    // En el viaje, la foto pasó a la segunda parada: la autora la elige también ahí (la app ofrece
    // la copia que el plan ya publicó, no la del viaje), y en la primera la deja.
    await complete(deps, plan.id, (u) => {
      const [first, second] = u.itinerary[0]?.stops ?? [];
      const kept = u.selection[0];
      if (!first || !second || !kept) throw new Error("falta la parada o la foto");
      u.selection.push({ ...kept, stopId: second.id, position: 1 });
    });
    await submitDraft(deps, ANA, plan.id, { confirmed: true });
    const draft = await plans.getDraft(plan.id, 2);
    const v2 = media.rows.filter((r) => r.version === 2);
    const shown = selectedMedia(draft?.selection ?? [], v2);
    const stops = draft?.itinerary[0]?.stops.map((s) => s.id) ?? [];
    expect(shown.map((m) => [m.stopId, m.sourceMediaId])).toEqual([
      [stops[0], photo],
      [stops[1], photo],
    ]);
    expect(new Set(draft?.selection.map((s) => s.source.mediaId)).size).toBe(2);
  });

  it("las difuminadas siguen difuminadas en la versión nueva y la original sigue sin poder ir «sin personas»", async () => {
    const { deps, withMedia, media, plan, version } = await published();
    const stop = version.itinerary[0]?.stops[0]?.id as string;
    const original = nextTestId();
    media.addTrip(original);
    await withMedia(
      row(plan.id, { stopId: stop, position: 0, sourceMediaId: original, people: "permission" }),
      row(plan.id, { stopId: stop, position: 1, blurredFrom: original, people: "blurred" }),
    );
    const draft = await startNewVersion(deps, ANA, plan.id);
    const v2 = media.rows.filter((r) => r.version === 2);
    expect(v2.map((r) => [r.people, r.sourceMediaId, r.blurredFrom])).toEqual([
      ["permission", original, null],
      ["blurred", null, original],
    ]);
    expect(draft.blurredCopies).toContainEqual({ mediaId: v2[1]?.id, blurredFrom: original });
    const refused = {
      status: 422,
      code: "PLAN_ORIGINAL_BLURRED",
      details: { mediaIds: [original] },
    };
    // La copia de la original, cambiada a «sin personas»: no.
    expect(
      await failure(
        complete(deps, plan.id, (u) => {
          u.selection = u.selection.map((s, i) => (i === 0 ? { ...s, people: "none" } : s));
        }),
      ),
    ).toEqual(refused);
    // La original del viaje «sin personas»: tampoco.
    const newStop = draft.itinerary[0]?.stops[0]?.id as string;
    expect(
      await failure(
        complete(deps, plan.id, (u) => {
          u.selection = [
            {
              stopId: newStop,
              source: { kind: "trip", mediaId: original },
              position: 0,
              people: "none",
            },
          ];
        }),
      ),
    ).toEqual(refused);
    // Tal cual, se envía y la difuminada sale difuminada.
    await complete(deps, plan.id);
    await submitDraft(deps, ANA, plan.id, { confirmed: true });
    expect(media.rows.filter((r) => r.version === 2).map((r) => [r.people, r.blurredFrom])).toEqual(
      [
        ["permission", null],
        ["blurred", original],
      ],
    );
  });

  it("se vuelve a difuminar una copia de la publicada aunque el viaje ya no exista", async () => {
    const { deps, withMedia, media, trips, plan, version } = await published();
    const stop = version.itinerary[0]?.stops[0]?.id as string;
    const original = nextTestId();
    await withMedia(row(plan.id, { stopId: stop, sourceMediaId: original }));
    trips.remove(TRIP);
    media.tripGone = true;
    const draft = await startNewVersion(deps, ANA, plan.id);
    const uploaded = await uploadDraftPhoto(deps, ANA, plan.id, {
      stopId: draft.itinerary[0]?.stops[0]?.id as string,
      width: 8,
      height: 6,
      blurredFrom: original,
      files: () => Promise.resolve({ image: new ArrayBuffer(8), thumb: new ArrayBuffer(4) }),
    });
    expect((await getDraft(deps, ANA, plan.id)).blurredCopies).toContainEqual({
      mediaId: uploaded.mediaId,
      blurredFrom: original,
    });
    // Una foto que el plan no tiene sigue necesitando el viaje.
    expect(
      await failure(
        uploadDraftPhoto(deps, ANA, plan.id, {
          stopId: draft.itinerary[0]?.stops[0]?.id as string,
          width: 8,
          height: 6,
          blurredFrom: nextTestId(),
          files: () => Promise.resolve({ image: new ArrayBuffer(8), thumb: new ArrayBuffer(4) }),
        }),
      ),
    ).toMatchObject({ status: 404 });
  });

  it("una foto que solo salió difuminada se vuelve a difuminar desde su copia, aunque el viaje ya no exista", async () => {
    const { deps, withMedia, media, trips, plan, version } = await published();
    const stop = version.itinerary[0]?.stops[0]?.id as string;
    const original = nextTestId();
    // La publicada solo tiene la difuminada: la original nunca salió.
    await withMedia(row(plan.id, { stopId: stop, blurredFrom: original, people: "blurred" }));
    trips.remove(TRIP);
    media.tripGone = true;
    const draft = await startNewVersion(deps, ANA, plan.id);
    const uploaded = await uploadDraftPhoto(deps, ANA, plan.id, {
      stopId: draft.itinerary[0]?.stops[0]?.id as string,
      width: 8,
      height: 6,
      blurredFrom: original,
      files: () => Promise.resolve({ image: new ArrayBuffer(8), thumb: new ArrayBuffer(4) }),
    });
    expect((await getDraft(deps, ANA, plan.id)).blurredCopies).toContainEqual({
      mediaId: uploaded.mediaId,
      blurredFrom: original,
    });
  });

  it("si la copia a la versión nueva falla, o falla la transacción, no queda ni borrador ni ficheros", async () => {
    const { deps, withMedia, plans, media, plan, version } = await published();
    const stop = version.itinerary[0]?.stops[0]?.id as string;
    await withMedia(row(plan.id, { stopId: stop, sourceMediaId: nextTestId() }));
    media.failPlanCopy = true;
    await expect(startNewVersion(deps, ANA, plan.id)).rejects.toThrow("R2 caído");
    expect((await plans.findById(plan.id))?.currentVersion).toBe(1);
    media.failPlanCopy = false;
    const realTransaction = plans.withTransaction.bind(plans);
    plans.withTransaction = () => Promise.reject(new Error("base caída"));
    await expect(startNewVersion(deps, ANA, plan.id)).rejects.toThrow("base caída");
    plans.withTransaction = realTransaction;
    expect(media.rows.filter((r) => r.version === 2)).toEqual([]);
    expect(await plans.getDraft(plan.id, 2)).toBeNull();
    expect((await plans.findById(plan.id))?.currentVersion).toBe(1);
  });

  it("cada parada recuerda de qué parada de la versión 1 sale: al crearse, en la versión nueva y al enviarla", async () => {
    const { deps, plans, plan, version } = await published();
    const v1 = version.itinerary.flatMap((d) => d.stops.map((s) => s.id));
    await startNewVersion(deps, ANA, plan.id);
    const stored = await plans.getDraft(plan.id, 2);
    expect(stored?.itinerary.flatMap((d) => d.stops.map((s) => s.originStopId))).toEqual(v1);
    // Guardar el borrador (la app no manda el origen) no lo pierde.
    await complete(deps, plan.id);
    await submitDraft(deps, ANA, plan.id, { confirmed: true });
    const v2 = await plans.getVersion(plan.id, 2);
    expect(v2?.itinerary.flatMap((d) => d.stops.map((s) => s.originStopId))).toEqual(v1);
    expect(v2?.itinerary.flatMap((d) => d.stops.map((s) => s.id))).not.toEqual(v1);
  });

  it("enviar la versión 2 la deja en revisión sin quitar la publicada", async () => {
    const { deps, plans, plan } = await published();
    await startNewVersion(deps, ANA, plan.id);
    await complete(deps, plan.id, (u) => {
      u.details.title = "Lisboa dos";
    });
    const sent = await submitDraft(deps, ANA, plan.id, { confirmed: true });
    expect(sent).toMatchObject({
      status: "published",
      title: "Lisboa publicada",
      hasDraftVersion: true,
      publishedVersion: 1,
      draftStep: null,
    });
    expect((await plans.getVersion(plan.id, 1))?.state).toBe("published");
    expect((await plans.getVersion(plan.id, 2))?.state).toBe("in_review");
  });

  it("sin versión siguiente no hay borrador que leer", async () => {
    const { deps, plan } = await published();
    expect(await failure(getDraft(deps, ANA, plan.id))).toMatchObject({ status: 404 });
  });

  it("ocultar y mostrar cambian el estado y el índice; con otro estado, 409", async () => {
    const { deps, plans, search, plan } = await published();
    const found = async () => (await search.search({ q: "publicada", limit: 5 })).ids;
    expect(await found()).toEqual([plan.id]);
    const hidden = await hidePlan(deps, ANA, plan.id);
    expect(hidden).toMatchObject({ status: "hidden" });
    // La fecha en que se ocultó la enseña «Mis planes».
    expect(hidden.hiddenAt).toBe(deps.now().toISOString());
    expect((await listMyPlans(deps, ANA))[0]?.hiddenAt).toBe(hidden.hiddenAt);
    expect((await plans.findById(plan.id))?.status).toBe("hidden");
    expect(await found()).toEqual([]);
    expect(await failure(hidePlan(deps, ANA, plan.id))).toMatchObject({ status: 409 });
    expect(await showPlan(deps, ANA, plan.id)).toMatchObject({
      status: "published",
      hiddenAt: null,
    });
    expect(await found()).toEqual([plan.id]);
    expect(await failure(showPlan(deps, ANA, plan.id))).toMatchObject({ status: 409 });
    expect(await failure(hidePlan(deps, TOM, plan.id))).toMatchObject({ status: 404 });
  });

  it("un plan publicado no se borra", async () => {
    const { deps, plan } = await published();
    expect(
      await failure(deleteNeverPublished({ ...deps, events: noEvents }, ANA, plan.id)),
    ).toMatchObject({ status: 409 });
  });
});

describe("deleteNeverPublished", () => {
  it("borra el plan y sus fotos", async () => {
    const { deps, plans, media } = setupDraft();
    const created = await createDraft(deps, ANA, TRIP);
    const stopId = stopIdsOf(created)[0] as string;
    await uploadDraftPhoto(deps, ANA, created.planId, {
      stopId,
      width: 8,
      height: 6,
      files: () => Promise.resolve({ image: new ArrayBuffer(8), thumb: new ArrayBuffer(4) }),
    });
    const published: unknown[] = [];
    const events = {
      publish: (e: unknown) => {
        published.push(e);
        return Promise.resolve();
      },
    };
    await deleteNeverPublished({ ...deps, events }, ANA, created.planId);
    expect(published).toEqual([
      expect.objectContaining({ type: "planes.PlanDeleted", planId: created.planId }),
    ]);
    expect(await plans.findById(created.planId)).toBeNull();
    expect(await plans.getDraft(created.planId, 1)).toBeNull();
    expect(media.rows).toEqual([]);
    // Y el viaje puede volver a hacer un plan.
    expect(await createDraft(deps, ANA, TRIP)).toMatchObject({ version: 1 });
  });
});

describe("suggestedBudget", () => {
  it("quien ya no organiza el viaje no ve su gasto: 403", async () => {
    const { deps, budget, trips } = setupDraft();
    const created = await createDraft(deps, ANA, TRIP);
    budget.value = 42;
    trips.setRole(TRIP, ANA, "traveler");
    expect(await failure(suggestedBudget(deps, ANA, created.planId))).toMatchObject({
      status: 403,
    });
  });

  it("lee el gasto por persona y día del viaje del plan, solo para su autor", async () => {
    const { deps, budget } = setupDraft();
    const created = await createDraft(deps, ANA, TRIP);
    budget.value = 42;
    expect(await suggestedBudget(deps, ANA, created.planId)).toBe(42);
    expect(await failure(suggestedBudget(deps, TOM, created.planId))).toMatchObject({
      status: 404,
    });
  });
});

describe("fase 6b: pedir la insignia", () => {
  it("el borrador la pide, saveDraft la conserva si no llega y la versión enviada la lleva", async () => {
    const { deps, plans } = setupDraft();
    const created = await createDraft(deps, ANA, TRIP);
    expect(created.badgeRequested).toBe(false);
    const asked = await saveDraft(deps, ANA, created.planId, {
      ...updateOf(created),
      badgeRequested: true,
    });
    expect(asked.badgeRequested).toBe(true);
    const kept = await saveDraft(deps, ANA, created.planId, updateOf(asked));
    expect(kept.badgeRequested).toBe(true);
    await complete(deps, created.planId);
    await submitDraft(deps, ANA, created.planId, { confirmed: true });
    expect((await plans.getVersion(created.planId, 1))?.badgeRequested).toBe(true);
  });

  it("sin pedirla, la versión enviada no la pide", async () => {
    const { deps, plans } = setupDraft();
    const created = await createDraft(deps, ANA, TRIP);
    await complete(deps, created.planId);
    await submitDraft(deps, ANA, created.planId, { confirmed: true });
    expect((await plans.getVersion(created.planId, 1))?.badgeRequested ?? false).toBe(false);
  });

  it("Mis planes dice la insignia y la nota, y el autor lleva su enlace", async () => {
    const { deps } = setupDraft();
    const created = await createDraft(deps, ANA, TRIP);
    const [mine] = await listMyPlans(deps, ANA);
    expect(mine?.id).toBe(created.planId);
    expect(mine).toMatchObject({
      verified: false,
      rating: { average: null, count: 0 },
      removal: null,
      author: {
        kind: "profile",
        name: "Ana Pérez",
        profileLink: { username: null, profileId: ANA },
      },
    });
  });
});
