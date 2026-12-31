import type { Draft as DraftView, DraftUpdate, MyPlan, PlanMedia } from "@app/contracts";
import { PLAN_STOP_MAX_PHOTOS } from "@app/contracts";
import { DomainError } from "@app/shared";
import {
  draftFromVersion,
  itineraryFromTrip,
  MAX_PHOTOS_PER_STOP,
  MAX_VIDEOS_PER_STOP,
  selectedMedia,
  stopsOf,
  submitProblems,
  versionOf,
  type Draft,
  type DraftDay,
  type DraftSelection,
} from "../domain/draft.js";
import type { EventBus } from "../../../platform/events.js";
import type { PlanDeleted } from "../domain/events.js";
import { ratingOf, type Plan } from "../domain/plan.js";
import {
  type AuthorNames,
  type PlanMediaRow,
  type PlanMediaWriter,
  type TripBudget,
  type TripMediaPicker,
  type TripSource,
} from "./ports.js";
import type { PlanRepository } from "./plan-repository.js";
import { authorOf } from "./public-use-cases.js";
import { reindexPlan } from "./reindex.js";
import type { SearchIndex } from "./search-index.js";

export type DraftDeps = {
  plans: PlanRepository;
  search: SearchIndex;
  trips: TripSource;
  budget: TripBudget;
  tripMedia: TripMediaPicker;
  media: PlanMediaWriter;
  authors: AuthorNames;
  /** Para lo que falla después de confirmar un envío y no debe romperlo. */
  errorReporter: { capture(error: unknown): void };
  newId(): string;
  now(): Date;
};

type Keep = { people: "none" | "blurred" | "permission" };

const notFound = () => new DomainError("NOT_FOUND", "No encontrado", 404);
const invalid = (message = "Petición no válida") =>
  new DomainError("INVALID_REQUEST", message, 400);
const conflict = (message: string) => new DomainError("ID_CONFLICT", message, 409);
const notSubmittable = (missing: string[]) =>
  new DomainError("PLAN_NOT_SUBMITTABLE", "Faltan cosas para enviar el plan", 422, { missing });

/** El plan de esta persona; de cualquier otra, o inexistente, 404 (no se dice que existe). */
async function ownedPlan(deps: DraftDeps, profileId: string, planId: string): Promise<Plan> {
  const plan = await deps.plans.findById(planId);
  if (!plan || plan.authorKind !== "profile" || plan.authorProfileId !== profileId) {
    throw notFound();
  }
  return plan;
}

/**
 * El borrador en curso de un plan: el de su versión en curso, mientras esa versión no sea la
 * publicada. En un plan publicado sin versión siguiente no hay borrador.
 */
async function currentDraft(deps: DraftDeps, plan: Plan): Promise<Draft> {
  if (plan.publishedVersion === plan.currentVersion) throw notFound();
  const draft = await deps.plans.getDraft(plan.id, plan.currentVersion);
  if (!draft) throw notFound();
  return draft;
}

/** Una versión en revisión no se edita ni se vuelve a enviar. */
async function assertNotInReview(deps: DraftDeps, plan: Plan): Promise<void> {
  const version = await deps.plans.getVersion(plan.id, plan.currentVersion);
  if (version?.state === "in_review") throw conflict("El plan está en revisión");
}

type BlurredCopy = { mediaId: string; blurredFrom: string };

/**
 * Las copias difuminadas de fotos del viaje que tiene el plan: las de la versión en curso y las de
 * la publicada (una versión nueva empieza sin ellas, y la original no puede volver sin más).
 */
async function blurredCopiesOf(
  deps: DraftDeps,
  plan: Plan,
  version: number,
): Promise<BlurredCopy[]> {
  const versions = new Set([version, plan.publishedVersion ?? version]);
  const rows = (
    await Promise.all([...versions].map((v) => deps.media.listForPlan(plan.id, v)))
  ).flat();
  return rows.flatMap((m) =>
    m.blurredFrom === null ? [] : [{ mediaId: m.id, blurredFrom: m.blurredFrom }],
  );
}

/**
 * Con una copia difuminada de una foto, la original solo va «con permiso»: elegida del viaje o
 * como la copia que el plan ya tiene de ella (la de la versión publicada).
 */
async function assertOriginalsNotExposed(
  deps: DraftDeps,
  plan: Plan,
  version: number,
  selection: DraftSelection[],
): Promise<void> {
  const blurred = new Set((await blurredCopiesOf(deps, plan, version)).map((c) => c.blurredFrom));
  const copyOf = new Map(
    (await deps.media.listForPlan(plan.id, version)).flatMap((m) =>
      m.sourceMediaId === null ? [] : [[m.id, m.sourceMediaId] as const],
    ),
  );
  const originalOf = (s: DraftSelection) =>
    s.source.kind === "trip" ? s.source.mediaId : copyOf.get(s.source.mediaId);
  const exposed = selection.flatMap((s) => {
    const original = originalOf(s);
    return original !== undefined && blurred.has(original) && s.people !== "permission"
      ? [original]
      : [];
  });
  if (exposed.length === 0) return;
  throw new DomainError(
    "PLAN_ORIGINAL_BLURRED",
    "De una foto difuminada solo se publica la original con permiso",
    422,
    { mediaIds: [...new Set(exposed)] },
  );
}

/**
 * Las fotos y vídeos del viaje que el plan ya publicó (copias en la versión publicada). Una copia
 * de una de ellas se puede elegir como medio del plan sin pasar por el viaje: ya está publicada.
 */
async function publishedTripSources(deps: DraftDeps, plan: Plan): Promise<Set<string>> {
  if (plan.publishedVersion === null) return new Set();
  const rows = await deps.media.listForPlan(plan.id, plan.publishedVersion);
  return new Set(rows.flatMap((m) => (m.sourceMediaId === null ? [] : [m.sourceMediaId])));
}

/**
 * Las fotos del viaje que la versión publicada enseña, tal cual (copias) o solo difuminadas: de
 * ellas el plan ya tiene una copia propia desde la que volver a difuminar sin el viaje.
 */
async function publishedOriginals(deps: DraftDeps, plan: Plan): Promise<Set<string>> {
  if (plan.publishedVersion === null) return new Set();
  const rows = await deps.media.listForPlan(plan.id, plan.publishedVersion);
  return new Set(rows.flatMap((m) => [m.sourceMediaId, m.blurredFrom].filter((id) => id !== null)));
}

/**
 * ¿Se puede elegir esta fila como medio del plan? Las fotos nuevas (difuminadas) siempre; una copia
 * de una foto del viaje, solo si esa foto ya está en la versión publicada (la versión nueva la
 * conserva). La copia de un envío que nunca se aprobó no: la foto pasa otra vez por el viaje.
 */
const ownedByPlan = (row: PlanMediaRow, published: Set<string>) =>
  row.sourceMediaId === null || published.has(row.sourceMediaId);

type TripCopy = NonNullable<DraftView["tripCopies"]>[number];

/** Las copias de fotos y vídeos del viaje que la versión conserva de la publicada. */
async function tripCopiesOf(deps: DraftDeps, plan: Plan, version: number): Promise<TripCopy[]> {
  const published = await publishedTripSources(deps, plan);
  if (published.size === 0) return [];
  return (await deps.media.listForPlan(plan.id, version)).flatMap((m) =>
    m.sourceMediaId !== null && published.has(m.sourceMediaId)
      ? [
          {
            mediaId: m.id,
            sourceMediaId: m.sourceMediaId,
            kind: m.kind,
            durationSeconds: m.durationSeconds,
          },
        ]
      : [],
  );
}

const viewOf = async (deps: DraftDeps, plan: Plan, draft: Draft): Promise<DraftView> =>
  draftView(
    draft,
    await blurredCopiesOf(deps, plan, draft.version),
    await tripCopiesOf(deps, plan, draft.version),
  );

// Solo para su autor: lleva la parada del viaje de la que sale cada una (la app busca sus fotos),
// de qué original sale cada copia difuminada o conservada y nada que no sea del borrador.
const draftView = (d: Draft, blurredCopies: BlurredCopy[], tripCopies: TripCopy[]): DraftView => ({
  planId: d.planId,
  version: d.version,
  city: d.city,
  step: d.step,
  details: d.details as DraftView["details"],
  itinerary: d.itinerary.map((day) => ({
    day: day.day,
    title: day.title,
    excursion: day.excursion as DraftView["itinerary"][number]["excursion"],
    stops: day.stops.map((s) => ({
      id: s.id,
      time: s.time,
      durationMinutes: s.durationMinutes,
      name: s.name,
      kind: s.kind,
      neighborhood: s.neighborhood,
      lat: s.lat,
      lng: s.lng,
      priceLevel: s.priceLevel as DraftView["itinerary"][number]["stops"][number]["priceLevel"],
      isHiddenGem: s.isHiddenGem,
      whatToDo: s.whatToDo,
      tip: s.tip,
      travelToNext:
        s.travelToNext as DraftView["itinerary"][number]["stops"][number]["travelToNext"],
      sources: s.sources,
      sourceStopId: s.sourceStopId,
    })),
  })),
  selection: d.selection,
  peopleConfirmed: d.peopleConfirmed,
  summaryTouched: d.summaryTouched,
  categoriesTouched: d.categoriesTouched,
  updatedAt: d.updatedAt.toISOString(),
  badgeRequested: d.badgeRequested === true,
  blurredCopies,
  tripCopies,
});

const mediaOf = (m: PlanMediaRow): PlanMedia => ({
  id: m.id,
  kind: m.kind,
  stopId: m.stopId,
  width: m.width,
  height: m.height,
  durationSeconds: m.durationSeconds,
  position: m.position,
});

/** La tarjeta del plan para su autor, con lo que se ve ahora: la versión publicada o la en curso. */
export async function myPlanOf(
  deps: DraftDeps,
  plan: Plan,
  /** La versión que enseña la tarjeta; por defecto, la publicada o, si no, la en curso. */
  only?: number,
): Promise<MyPlan> {
  const shown = only ?? plan.publishedVersion ?? plan.currentVersion;
  const row = await deps.plans.getVersion(plan.id, shown);
  const draft = row ? null : await deps.plans.getDraft(plan.id, shown);
  const itinerary = row?.itinerary ?? draft?.itinerary ?? [];
  const media = await deps.media.listForPlan(plan.id, shown);
  const cover = media.find((m) => m.kind === "photo") ?? media[0];
  const hasDraftVersion =
    plan.publishedVersion !== null && plan.currentVersion !== plan.publishedVersion;
  const currentRow =
    plan.currentVersion === shown ? row : await deps.plans.getVersion(plan.id, plan.currentVersion);
  const editing =
    plan.publishedVersion !== plan.currentVersion && currentRow?.state !== "in_review";
  const currentDraft = editing ? await deps.plans.getDraft(plan.id, plan.currentVersion) : null;
  // El rechazo se ve mientras la versión en curso siga rechazada: reenviarla lo quita.
  const review =
    currentRow?.state === "rejected"
      ? await deps.plans.latestReview(plan.id, plan.currentVersion)
      : null;
  // La parada de cada medio marcado sale de los ficheros de la versión rechazada.
  const marked =
    review?.decision !== "rejected"
      ? []
      : plan.currentVersion === shown
        ? media
        : await deps.media.listForPlan(plan.id, plan.currentVersion);
  const stopOf = new Map(marked.map((m) => [m.id, m.stopId]));
  const rejection: MyPlan["rejection"] =
    review?.decision === "rejected"
      ? {
          reasons: (review.reasons as NonNullable<MyPlan["rejection"]>["reasons"]).map((reason) =>
            reason.mediaIds === undefined
              ? reason
              : {
                  ...reason,
                  media: reason.mediaIds.map((mediaId) => ({
                    mediaId,
                    stopId: stopOf.get(mediaId) ?? null,
                  })),
                },
          ),
          note: review.note,
          at: review.createdAt.toISOString(),
        }
      : null;
  return {
    id: plan.id,
    title: row?.title ?? draft?.details.title ?? "",
    city: row?.city ?? draft?.city ?? "",
    country: row?.country ?? draft?.country ?? "",
    days: itinerary.length,
    stops: itinerary.reduce((sum, d) => sum + d.stops.length, 0),
    categories: (row?.categories ?? draft?.details.categories ?? []) as MyPlan["categories"],
    author: await authorOf(deps, plan),
    uses: plan.uses,
    cover: cover ? mediaOf(cover) : null,
    featured: plan.featured,
    verified: plan.verified === true,
    rating: ratingOf(plan),
    status: plan.status,
    draftStep: currentDraft?.step ?? null,
    rejection,
    publishedVersion: plan.publishedVersion,
    hasDraftVersion,
    sourceTripId: null,
    hiddenAt: plan.status === "hidden" ? (plan.hiddenAt?.toISOString() ?? null) : null,
    // El motivo es de las normas; quién denunció no sale nunca.
    removal:
      plan.status === "removed" && plan.removedAt
        ? { reason: plan.removedReason ?? "", at: plan.removedAt.toISOString() }
        : null,
  };
}

/** Mis planes, el más reciente primero. */
export async function listMyPlans(deps: DraftDeps, profileId: string): Promise<MyPlan[]> {
  const mine = await deps.plans.listByAuthor(profileId);
  const out: MyPlan[] = [];
  // El viaje de origen solo se dice a su autor, en su lista: con él la app sabe qué viaje ya tiene plan.
  for (const plan of mine) {
    out.push({ ...(await myPlanOf(deps, plan)), sourceTripId: plan.sourceTripId });
  }
  return out;
}

/** Itinerario inicial desde un viaje que organizo; el plan es una copia, nunca una vista en vivo. */
export async function createDraft(
  deps: DraftDeps,
  profileId: string,
  tripId: string,
): Promise<DraftView> {
  // Quien no es miembro (404) o no organiza (403) lo dice `viajes`, antes de mirar nada más.
  const source = await deps.trips.readForPlan(profileId, tripId);
  const existing = await deps.plans.findBySourceTrip(tripId);
  const exists = (found: Plan | null) =>
    new DomainError(
      "PLAN_ALREADY_EXISTS",
      "Este viaje ya tiene un plan",
      409,
      found?.authorProfileId === profileId ? { planId: found.id } : undefined,
    );
  if (existing) throw exists(existing);
  if (source.stops.length === 0) throw notSubmittable(["stops"]);

  const now = deps.now();
  const planId = deps.newId();
  const draft: Draft = {
    planId,
    version: 1,
    step: 1,
    details: {
      title: source.trip.name.slice(0, 90).trim(),
      summary: "",
      categories: [],
      forWhom: "",
      pace: null,
      bestTime: "",
      budgetPerDayEur: null,
      tips: [],
    },
    itinerary: itineraryFromTrip(source.stops, [], () => deps.newId()),
    selection: [],
    peopleConfirmed: false,
    summaryTouched: false,
    categoriesTouched: false,
    city: source.trip.destinationName,
    // El viaje no guarda el país: queda vacío hasta que lo ponga la revisión.
    country: "",
    timeZone: source.trip.timeZone,
    updatedAt: now,
  };
  const plan: Plan = {
    id: planId,
    authorKind: "profile",
    authorProfileId: profileId,
    slug: null,
    status: "draft",
    publishedVersion: null,
    currentVersion: 1,
    featured: false,
    uses: 0,
    sourceTripId: tripId,
    createdAt: now,
    updatedAt: now,
  };
  try {
    await deps.plans.insertDraftPlan(plan, draft);
  } catch (error) {
    // Dos peticiones a la vez: gana la primera y la otra dice cuál es.
    const winner = await deps.plans.findBySourceTrip(tripId);
    if (winner) throw exists(winner);
    throw error;
  }
  return viewOf(deps, plan, draft);
}

export async function getDraft(
  deps: DraftDeps,
  profileId: string,
  planId: string,
): Promise<DraftView> {
  const plan = await ownedPlan(deps, profileId, planId);
  return viewOf(deps, plan, await currentDraft(deps, plan));
}

/** Gasto real por persona y día del viaje del plan, para «Mostrar mi gasto real como presupuesto». */
export async function suggestedBudget(
  deps: DraftDeps,
  profileId: string,
  planId: string,
): Promise<number | null> {
  const plan = await ownedPlan(deps, profileId, planId);
  if (plan.sourceTripId === null) return null;
  await deps.trips.readForPlan(profileId, plan.sourceTripId);
  return deps.budget.perPersonPerDay(plan.sourceTripId);
}

/**
 * Las fotos y vídeos elegidos para el plan: de qué parada son, cuántos caben y de quién se puede
 * elegir. Un medio del viaje que ya no existe se acepta (el borrador es tolerante; se avisa al
 * enviar); uno de un recuerdo `private` ajeno, 404.
 */
async function checkSelection(
  deps: DraftDeps,
  profileId: string,
  plan: Plan,
  version: number,
  itinerary: DraftDay[],
  selection: DraftSelection[],
): Promise<void> {
  const stopIds = new Set(stopsOf(itinerary).map((s) => s.id));
  const seen = new Set<string>();
  for (const item of selection) {
    if (!stopIds.has(item.stopId)) throw invalid("La foto es de una parada que no está en el plan");
    // La original sin difuminar nunca va con «difuminar»: ese caso apunta a la foto nueva del plan.
    if (item.people === "blurred" && item.source.kind === "trip") {
      throw invalid("Una foto difuminada es una foto nueva del plan");
    }
    const key = `${item.stopId}#${item.source.kind}#${item.source.mediaId}`;
    if (seen.has(key)) throw invalid("La misma foto dos veces en una parada");
    seen.add(key);
  }

  const kinds = new Map<string, "photo" | "video">();
  const fromPlan = selection.filter((s) => s.source.kind === "plan");
  if (fromPlan.length > 0) {
    const own = new Map((await deps.media.listForPlan(plan.id, version)).map((m) => [m.id, m]));
    const published = await publishedTripSources(deps, plan);
    for (const item of fromPlan) {
      const found = own.get(item.source.mediaId);
      // Las fotos nuevas del plan (difuminadas) y las copias que conserva de la publicada; la copia
      // de un envío sin aprobar no se vuelve a elegir: la foto pasa otra vez por el viaje.
      if (!found || !ownedByPlan(found, published)) throw notFound();
      kinds.set(`plan#${item.source.mediaId}`, found.kind);
    }
  }
  const fromTrip = selection.filter((s) => s.source.kind === "trip");
  if (fromTrip.length > 0 && plan.sourceTripId !== null) {
    let found: Awaited<ReturnType<TripMediaPicker["getForPlan"]>> = [];
    try {
      found = await deps.tripMedia.getForPlan(
        profileId,
        plan.sourceTripId,
        fromTrip.map((s) => s.source.mediaId),
      );
    } catch (error) {
      // Si ya no estoy en el viaje o no existe, no se sabe de qué tipo es nada: se dirá al enviar.
      if (!(error instanceof DomainError) || error.status !== 404) throw error;
    }
    for (const m of found) {
      if (!m.visibleToProfile) throw notFound();
      kinds.set(`trip#${m.id}`, m.kind);
    }
  }

  assertCaps(selection, kinds);
  await assertOriginalsNotExposed(deps, plan, version, selection);
}

/** Fotos y vídeos por parada, con el tipo ya resuelto (un vídeo pendiente al guardar puede ya estar listo). */
function assertCaps(selection: DraftSelection[], kinds: Map<string, "photo" | "video">): void {
  const photos = new Map<string, number>();
  const videos = new Map<string, number>();
  for (const item of selection) {
    const kind = kinds.get(`${item.source.kind}#${item.source.mediaId}`);
    const into = kind === "video" ? videos : kind === "photo" ? photos : null;
    if (into) into.set(item.stopId, (into.get(item.stopId) ?? 0) + 1);
  }
  if ([...photos.values()].some((n) => n > MAX_PHOTOS_PER_STOP)) {
    throw invalid(`Una parada lleva como mucho ${String(PLAN_STOP_MAX_PHOTOS)} fotos`);
  }
  if ([...videos.values()].some((n) => n > MAX_VIDEOS_PER_STOP)) {
    throw invalid("Una parada lleva como mucho un vídeo");
  }
}

/**
 * Guarda lo que el autor ha editado. Se pueden ordenar y quitar paradas, no añadir. Con `ifMatch`
 * (el `updatedAt` del borrador que editó), si otro dispositivo guardó después: 412.
 */
export async function saveDraft(
  deps: DraftDeps,
  profileId: string,
  planId: string,
  input: DraftUpdate,
  ifMatch?: string,
): Promise<DraftView> {
  const plan = await ownedPlan(deps, profileId, planId);
  const current = await currentDraft(deps, plan);
  await assertNotInReview(deps, plan);
  if (ifMatch !== undefined && Date.parse(ifMatch) !== current.updatedAt.getTime()) {
    throw new DomainError(
      "PRECONDITION_FAILED",
      "El borrador ha cambiado en otro dispositivo",
      412,
    );
  }

  // Días seguidos desde el 1 (se admiten vacíos: el viaje puede tenerlos; enviar los rechaza).
  if (input.itinerary.some((d, i) => d.day !== i + 1)) {
    throw invalid("Los días del plan van seguidos desde el 1");
  }
  const known = new Map(stopsOf(current.itinerary).map((s) => [s.id, s]));
  const used = new Set<string>();
  const itinerary: DraftDay[] = input.itinerary.map((day) => ({
    day: day.day,
    title: day.title,
    excursion: day.excursion,
    stops: day.stops.map((s) => {
      const before = known.get(s.id);
      if (!before || used.has(s.id)) throw invalid("Parada desconocida");
      used.add(s.id);
      // Lo que no manda la app (de qué parada del viaje y de qué versión sale) lo pone el servidor.
      return { ...s, sourceStopId: before.sourceStopId, originStopId: before.originStopId ?? null };
    }),
  }));
  await checkSelection(deps, profileId, plan, current.version, itinerary, input.selection);

  const saved: Draft = {
    ...current,
    step: input.step,
    details: input.details,
    itinerary,
    selection: input.selection,
    peopleConfirmed: input.peopleConfirmed,
    summaryTouched: input.summaryTouched ?? current.summaryTouched,
    categoriesTouched: input.categoriesTouched ?? current.categoriesTouched,
    badgeRequested: input.badgeRequested ?? current.badgeRequested ?? false,
    updatedAt: deps.now(),
  };
  await deps.plans.saveDraft(saved);
  return viewOf(deps, plan, saved);
}

/** Rehace el itinerario con el viaje de ahora; los textos de las paradas que siguen se conservan. */
export async function reloadDraft(
  deps: DraftDeps,
  profileId: string,
  planId: string,
): Promise<DraftView> {
  const plan = await ownedPlan(deps, profileId, planId);
  const current = await currentDraft(deps, plan);
  await assertNotInReview(deps, plan);
  if (plan.sourceTripId === null) throw notFound();
  const source = await deps.trips.readForPlan(profileId, plan.sourceTripId);
  if (source.stops.length === 0) throw notSubmittable(["stops"]);

  const itinerary = itineraryFromTrip(source.stops, stopsOf(current.itinerary), () => deps.newId());
  const alive = new Set(stopsOf(itinerary).map((s) => s.id));
  const saved: Draft = {
    ...current,
    itinerary,
    // Las fotos de una parada que ya no está no tienen dónde ir.
    selection: current.selection.filter((s) => alive.has(s.stopId)),
    city: source.trip.destinationName,
    timeZone: source.trip.timeZone,
    updatedAt: deps.now(),
  };
  await deps.plans.saveDraft(saved);
  return viewOf(deps, plan, saved);
}

export type DraftPhotoInput = {
  /**
   * Id elegido por el cliente: repetir la subida con lo mismo devuelve la foto guardada sin crear
   * otra; con otra cosa, 409 `ID_CONFLICT`. Sin él, el servidor pone uno.
   */
  id?: string | undefined;
  stopId: string;
  width: number;
  height: number;
  /** La foto del viaje de la que sale, si es su copia difuminada. */
  blurredFrom?: string | undefined;
  /** Los ficheros se leen al final, ya comprobado todo lo demás. */
  files(): Promise<{ image: ArrayBuffer; thumb: ArrayBuffer }>;
};

/** Sube una foto nueva (la difuminada) al álbum de una parada del borrador. */
export async function uploadDraftPhoto(
  deps: DraftDeps,
  profileId: string,
  planId: string,
  input: DraftPhotoInput,
): Promise<{ mediaId: string }> {
  const plan = await ownedPlan(deps, profileId, planId);
  const draft = await currentDraft(deps, plan);
  await assertNotInReview(deps, plan);
  if (!stopsOf(draft.itinerary).some((s) => s.id === input.stopId)) {
    throw invalid("La parada no está en el borrador");
  }
  const from = input.blurredFrom;
  const rows = await deps.media.listForPlan(plan.id, draft.version);
  // Un reintento de una foto que ya está en el borrador: `medios` devuelve la guardada si es la
  // misma (o 409), sin contarla para el tope ni borrarla como copia anterior de su original.
  if (input.id !== undefined && rows.some((m) => m.id === input.id)) {
    const replayed = await deps.media.putBlurredPhoto({
      id: input.id,
      planId: plan.id,
      version: draft.version,
      stopId: input.stopId,
      position: 0,
      width: input.width,
      height: input.height,
      people: "blurred",
      blurredFrom: from ?? null,
      files: await input.files(),
    });
    return { mediaId: replayed.id };
  }
  // Una foto que el plan ya publicó (y conserva), tal cual o solo difuminada, se difumina sin pasar
  // por el viaje: puede no existir ya, y la de solo difuminada parte de su copia difuminada.
  // Cualquier otra tiene que ser una foto del viaje que puedo usar.
  const kept =
    from !== undefined &&
    (await publishedOriginals(deps, plan)).has(from) &&
    rows.some((m) => m.kind === "photo" && (m.sourceMediaId === from || m.blurredFrom === from));
  if (from !== undefined && !kept) {
    if (plan.sourceTripId === null) throw notFound();
    const [original] = await deps.tripMedia.getForPlan(profileId, plan.sourceTripId, [from]);
    if (!original?.visibleToProfile || original.kind !== "photo") throw notFound();
  }
  // Las copias anteriores de la misma original se sustituyen: no cuentan para el tope.
  const earlier = from === undefined ? [] : rows.filter((m) => m.blurredFrom === from);
  const own = rows.filter(
    (m) =>
      m.stopId === input.stopId &&
      m.kind === "photo" &&
      m.sourceMediaId === null &&
      !earlier.includes(m),
  );
  if (own.length >= MAX_PHOTOS_PER_STOP) {
    throw new DomainError(
      "TOO_MANY_PHOTOS",
      `Una parada lleva como mucho ${String(PLAN_STOP_MAX_PHOTOS)} fotos`,
      422,
    );
  }
  const created = await deps.media.putBlurredPhoto({
    ...(input.id === undefined ? {} : { id: input.id }),
    planId: plan.id,
    version: draft.version,
    stopId: input.stopId,
    position: own.length,
    width: input.width,
    height: input.height,
    people: "blurred",
    blurredFrom: from ?? null,
    files: await input.files(),
  });
  // De las anteriores solo queda la que esté elegida, hasta que se guarde la selección con la nueva.
  const chosen = new Set(draft.selection.map((s) => s.source.mediaId));
  await deps.media.removeMany(
    plan.id,
    draft.version,
    earlier.filter((m) => !chosen.has(m.id)).map((m) => m.id),
  );
  return { mediaId: created.id };
}

/**
 * Envía la versión en curso a revisión. Las reglas viven aquí: no en el modelo. Las fotos y vídeos
 * del viaje se copian a R2 fuera de la transacción; si esta falla, se borra lo copiado.
 */
export async function submitDraft(
  deps: DraftDeps,
  profileId: string,
  planId: string,
  input: { confirmed: boolean },
): Promise<MyPlan> {
  const plan = await ownedPlan(deps, profileId, planId);
  const draft = await currentDraft(deps, plan);
  await assertNotInReview(deps, plan);
  const missing = submitProblems(draft, input.confirmed);
  if (missing.length > 0) throw notSubmittable(missing);
  const tripItems = draft.selection.filter((s) => s.source.kind === "trip");
  const planItems = draft.selection.filter((s) => s.source.kind === "plan");
  // Un medio del plan elegido en dos paradas (una foto publicada que en el viaje se movió de parada
  // y se elige también en la nueva): cada vez que se repite necesita su copia, porque una fila solo
  // tiene una parada. La primera vez se queda con la fila; las demás se copian antes de enviar.
  const seen = new Set<string>();
  const repeated = planItems.filter((s) => {
    const again = seen.has(s.source.mediaId);
    seen.add(s.source.mediaId);
    return again;
  });
  const firstPlanItems = planItems.filter((s) => !repeated.includes(s));
  // Las fotos y vídeos nuevos del viaje solo salen de un viaje que sigo organizando (403 si ya no,
  // 404 si ya no existe). Sin ellos, el plan ya es una copia: se envía sin mirar el viaje (una
  // versión nueva con lo que ya tenía, o un rechazado con solo fotos del plan).
  const tripId = plan.sourceTripId;
  if (tripItems.length > 0) {
    if (tripId === null) throw notFound();
    await deps.trips.readForPlan(profileId, tripId);
  }
  const keep = firstPlanItems.map((s) => ({
    mediaId: s.source.mediaId,
    stopId: s.stopId,
    position: s.position,
    people: s.people,
  }));
  const gone = (mediaIds: string[]) =>
    new DomainError("PLAN_MEDIA_MISSING", "Faltan fotos o vídeos del viaje", 409, { mediaIds });

  // Antes de tocar nada: ¿siguen estando las fotos elegidas?
  const kinds = new Map<string, "photo" | "video">();
  const own = new Map((await deps.media.listForPlan(plan.id, draft.version)).map((m) => [m.id, m]));
  const published = await publishedTripSources(deps, plan);
  const lostOwn: string[] = [];
  for (const s of planItems) {
    const row = own.get(s.source.mediaId);
    if (!row || !ownedByPlan(row, published)) lostOwn.push(s.source.mediaId);
    else kinds.set(`plan#${row.id}`, row.kind);
  }
  let lostTrip: string[] = [];
  if (tripItems.length > 0 && tripId !== null) {
    const ids = [...new Set(tripItems.map((s) => s.source.mediaId))];
    try {
      const found = await deps.tripMedia.getForPlan(profileId, tripId, ids);
      const usable = found.filter((m) => m.visibleToProfile);
      for (const m of usable) kinds.set(`trip#${m.id}`, m.kind);
      const ok = new Set(usable.map((m) => m.id));
      lostTrip = ids.filter((id) => !ok.has(id));
    } catch (error) {
      // El viaje ya no existe o ya no estoy en él: ninguna de sus fotos está.
      if (!(error instanceof DomainError) || error.status !== 404) throw error;
      lostTrip = ids;
    }
  }
  if (lostOwn.length + lostTrip.length > 0) throw gone([...lostOwn, ...lostTrip]);
  await assertNotBlocked(deps.plans, plan.id, tripItems, planItems, own);
  assertCaps(draft.selection, kinds);
  await assertOriginalsNotExposed(deps, plan, draft.version, draft.selection);

  // Se copia lo nuevo sin tocar lo que hubiera: lo anterior solo se retira cuando el envío ya está
  // confirmado, y si falla se borra únicamente lo que ha creado ESTA petición.
  let created: { id: string; stopId: string | null; position: number; people: Keep["people"] }[] =
    [];
  if (tripItems.length > 0 && tripId !== null) {
    const copied = await deps.media.copyFromTrip(profileId, {
      planId: plan.id,
      version: draft.version,
      tripId,
      items: tripItems.map((s) => ({
        mediaId: s.source.mediaId,
        stopId: s.stopId,
        position: s.position,
        people: s.people,
      })),
    });
    if (copied.missing.length > 0) throw gone(copied.missing);
    created = copied.media;
  }
  const undo = () =>
    deps.media
      .removeMany(
        plan.id,
        draft.version,
        created.map((m) => m.id),
      )
      .catch(() => undefined);
  // Las repetidas: una copia por cada parada de más, y la selección guardada apunta a ella.
  let sent = draft;
  if (repeated.length > 0) {
    let copies: Awaited<ReturnType<DraftDeps["media"]["copyFromPlan"]>>;
    try {
      copies = await deps.media.copyFromPlan({
        planId: plan.id,
        fromVersion: draft.version,
        toVersion: draft.version,
        items: repeated.map((s) => ({
          mediaId: s.source.mediaId,
          stopId: s.stopId,
          position: s.position,
          people: s.people,
        })),
      });
    } catch (error) {
      await undo();
      throw error;
    }
    created = [...created, ...copies];
    const copyOf = new Map(repeated.map((s, index) => [s, copies[index]?.id as string]));
    sent = {
      ...draft,
      selection: draft.selection.map((s) => {
        const copy = copyOf.get(s);
        return copy === undefined ? s : { ...s, source: { kind: "plan", mediaId: copy } };
      }),
    };
  }

  const now = deps.now();
  let next: Plan;
  try {
    next = await deps.plans.withTransaction(async (tx) => {
      // Dos envíos a la vez: el segundo espera aquí y ve la versión ya en revisión.
      const locked = await tx.findByIdForUpdate(planId);
      if (!locked) throw notFound();
      const existing = await tx.getVersion(planId, draft.version);
      if (existing?.state === "in_review") throw conflict("El plan está en revisión");
      // Otra vez con el plan reservado: una foto que la moderación bloqueó mientras se copiaba no
      // entra en la versión en revisión (el `undo` de abajo borra lo copiado).
      await assertNotBlocked(tx, planId, tripItems, planItems, own);
      const updated: Plan = {
        ...locked,
        // Un plan que ya se publicó sigue publicado mientras se revisa su versión siguiente.
        status: locked.publishedVersion === null ? "in_review" : locked.status,
        updatedAt: now,
      };
      await tx.putVersion(versionOf(sent, now));
      if (sent !== draft) await tx.saveDraft({ ...sent, updatedAt: now });
      await tx.update(updated);
      return updated;
    });
  } catch (error) {
    await undo();
    throw error;
  }
  // Confirmado: ya sobra lo de un envío anterior (rechazado) y lo que dejó de estar elegido.
  try {
    await deps.media.arrange(plan.id, draft.version, [
      ...keep,
      ...created.map((m) => ({
        mediaId: m.id,
        stopId: m.stopId,
        position: m.position,
        people: m.people,
      })),
    ]);
  } catch (error) {
    // El envío ya está confirmado: lo que sobre se retira en el siguiente `arrange` de esta versión.
    deps.errorReporter.capture(error);
  }
  return myPlanOf(deps, next);
}

/**
 * Lo que la moderación (o un borrado de cuenta) quitó del plan no vuelve: ni elegido del viaje ni
 * como copia o difuminada de esa foto. Si no, 422 `PLAN_MEDIA_BLOCKED` con los ids del viaje.
 */
async function assertNotBlocked(
  plans: Pick<DraftDeps["plans"], "listBlockedMedia">,
  planId: string,
  tripItems: DraftSelection[],
  planItems: DraftSelection[],
  own: Map<string, PlanMediaRow>,
): Promise<void> {
  const blocked = new Set(await plans.listBlockedMedia(planId));
  if (blocked.size === 0) return;
  const hits = new Set<string>();
  for (const s of tripItems) if (blocked.has(s.source.mediaId)) hits.add(s.source.mediaId);
  for (const s of planItems) {
    const row = own.get(s.source.mediaId);
    for (const origin of [row?.sourceMediaId, row?.blurredFrom]) {
      if (origin && blocked.has(origin)) hits.add(origin);
    }
  }
  if (hits.size === 0) return;
  throw new DomainError(
    "PLAN_MEDIA_BLOCKED",
    "Esa foto se quitó del plan y no se puede volver a publicar",
    422,
    { mediaIds: [...hits] },
  );
}

/**
 * Crea la versión siguiente de un plan publicado (o retirado: una versión nueva aprobada lo
 * devuelve) como borrador; la publicada sigue a la vista.
 */
export async function startNewVersion(
  deps: DraftDeps,
  profileId: string,
  planId: string,
): Promise<DraftView> {
  const plan = await ownedPlan(deps, profileId, planId);
  if (plan.publishedVersion === null) throw conflict("El plan aún no se ha publicado");
  if (plan.currentVersion !== plan.publishedVersion) {
    throw conflict("Ya hay un borrador o una versión en revisión");
  }
  if (plan.status !== "published" && plan.status !== "hidden" && plan.status !== "removed") {
    throw conflict("El plan no está publicado");
  }
  const published = await deps.plans.getVersion(plan.id, plan.publishedVersion);
  if (!published) throw notFound();

  // De dónde salía cada parada del viaje: lo sabe el borrador de la versión publicada, si se guardó.
  const before = await deps.plans.getDraft(plan.id, published.version);
  const sourceOf = new Map(
    stopsOf(before?.itinerary ?? []).flatMap((s) =>
      s.sourceStopId === null ? [] : [[s.id, s.sourceStopId] as const],
    ),
  );
  const now = deps.now();
  const { draft, stopIds } = draftFromVersion(
    published,
    plan.currentVersion + 1,
    sourceOf,
    () => deps.newId(),
    now,
  );
  // Lo publicado pasa tal cual a la versión nueva como medios propios del plan: se copia en R2
  // (fuera de la transacción) con su parada nueva, su posición y sus personas, y las difuminadas
  // siguen sabiendo de qué original salen. Así la versión nueva no depende del viaje: borrar el
  // viaje o una de sus fotos, o dejar de organizarlo, no la rompe ni hace volver lo borrado.
  // Solo lo que de verdad salió: lo que elige la selección de la publicada (una fila que debía
  // retirarse y no se pudo no pasa a la versión nueva).
  const media = selectedMedia(
    before?.selection ?? [],
    await deps.media.listForPlan(plan.id, published.version),
  );
  const carried = media.flatMap((m) => {
    const stopId = m.stopId === null ? undefined : stopIds.get(m.stopId);
    return stopId ? [{ mediaId: m.id, stopId, position: m.position, people: m.people }] : [];
  });
  const copies =
    carried.length === 0
      ? []
      : await deps.media.copyFromPlan({
          planId: plan.id,
          fromVersion: published.version,
          toVersion: draft.version,
          items: carried,
        });
  draft.selection = copies.map((c): DraftSelection => ({
    stopId: c.stopId as string,
    source: { kind: "plan", mediaId: c.id },
    position: c.position,
    people: c.people,
  }));
  if (before) draft.peopleConfirmed = before.peopleConfirmed;
  const undo = () =>
    deps.media
      .removeMany(
        plan.id,
        draft.version,
        copies.map((c) => c.id),
      )
      .catch(() => undefined);
  try {
    await deps.plans.withTransaction(async (tx) => {
      // Dos peticiones a la vez: la segunda ve que ya hay versión siguiente.
      const locked = await tx.findByIdForUpdate(plan.id);
      if (!locked) throw notFound();
      if (locked.currentVersion !== locked.publishedVersion) {
        throw conflict("Ya hay un borrador o una versión en revisión");
      }
      await tx.update({ ...locked, currentVersion: draft.version, updatedAt: now });
      await tx.saveDraft(draft);
    });
  } catch (error) {
    await undo();
    throw error;
  }
  return viewOf(deps, { ...plan, currentVersion: draft.version }, draft);
}

/**
 * Cambia el estado de un plan mío con la fila bloqueada: una retirada de la moderación a la vez
 * no se pierde (ni se deshace) por un «Ocultar» o un «Mostrar» que leyó el plan antes.
 */
async function switchStatus(
  deps: DraftDeps,
  profileId: string,
  planId: string,
  change: (plan: Plan) => Plan,
): Promise<MyPlan> {
  await ownedPlan(deps, profileId, planId);
  const next = await deps.plans.withTransaction(async (tx) => {
    const locked = await tx.findByIdForUpdate(planId);
    if (!locked) throw notFound();
    const changed = change(locked);
    await tx.update(changed);
    return changed;
  });
  await reindexPlan(deps, planId);
  return myPlanOf(deps, next);
}

/** Quita el plan de Descubrir y Buscar; quien lo guardó lo sigue viendo. */
export async function hidePlan(
  deps: DraftDeps,
  profileId: string,
  planId: string,
): Promise<MyPlan> {
  return switchStatus(deps, profileId, planId, (plan) => {
    if (plan.status !== "published") throw conflict("El plan no está publicado");
    const now = deps.now();
    return { ...plan, status: "hidden", updatedAt: now, hiddenAt: now };
  });
}

/** Lo vuelve a mostrar. Un plan retirado por moderación no: solo vuelve con una versión nueva. */
export async function showPlan(
  deps: DraftDeps,
  profileId: string,
  planId: string,
): Promise<MyPlan> {
  return switchStatus(deps, profileId, planId, (plan) => {
    if (plan.status !== "hidden") throw conflict("El plan no está oculto");
    return { ...plan, status: "published", updatedAt: deps.now(), hiddenAt: null };
  });
}

/**
 * Borra un plan que nunca se publicó, con sus fotos; uno que ya salió solo se oculta. Lo anuncia con
 * `planes.PlanDeleted`, como el borrado de cuenta.
 */
export async function deleteNeverPublished(
  deps: DraftDeps & { events: Pick<EventBus, "publish"> },
  profileId: string,
  planId: string,
): Promise<void> {
  const plan = await ownedPlan(deps, profileId, planId);
  if (plan.publishedVersion !== null) throw conflict("El plan ya se publicó alguna vez");
  await deps.plans.deletePlan(planId);
  // Nada más borrar las filas: un fallo de R2 después no deja sus reseñas sin anunciar.
  const deleted: PlanDeleted = { type: "planes.PlanDeleted", occurredAt: deps.now(), planId };
  await deps.events.publish(deleted);
  await deps.media.deletePlan(planId);
}
