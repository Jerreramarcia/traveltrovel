import {
  lineageOf,
  type Excursion,
  type PlanDay,
  type PlanStop,
  type PlanVersion,
  type TravelToNext,
} from "./plan.js";

/** Fotos como mucho por parada de un plan, y vídeos. */
export const MAX_PHOTOS_PER_STOP = 12;
export const MAX_VIDEOS_PER_STOP = 1;
/** Mínimos de enviar a revisión (los topes de texto los pone el contrato). */
export const MIN_TITLE = 4;
export const MIN_SUMMARY = 20;
/** Duración que se da a una parada que llega sin ella, como el mínimo habitual de una visita. */
export const DEFAULT_DURATION_MINUTES = 60;

export type PeopleMode = "none" | "blurred" | "permission";

/** Parada del borrador: tolerante (casi todo puede faltar). `sourceStopId` solo lo ve su autor, en el borrador. */
export type DraftStop = {
  id: string;
  /** Parada del viaje de la que sale; sirve a «Volver a cargar desde el viaje». */
  sourceStopId: string | null;
  time: string | null;
  durationMinutes: number | null;
  name: string;
  kind: string;
  neighborhood: string;
  lat: number | null;
  lng: number | null;
  priceLevel: string | null;
  isHiddenGem: boolean;
  whatToDo: string;
  tip: string | null;
  travelToNext: TravelToNext | null;
  sources: string[];
  /** La parada de una versión anterior de la que sale (su linaje); `null` en una parada nueva. */
  originStopId?: string | null;
};

export type DraftDay = {
  day: number;
  title: string;
  excursion: Excursion | null;
  stops: DraftStop[];
};

export type DraftDetails = {
  title: string;
  summary: string;
  categories: string[];
  forWhom: string;
  pace: string | null;
  bestTime: string;
  budgetPerDayEur: number | null;
  tips: string[];
};

export type DraftSelection = {
  stopId: string;
  source: { kind: "trip" | "plan"; mediaId: string };
  position: number;
  people: PeopleMode;
  /** El autor confirmó publicar algo de un recuerdo «Solo tú». Solo lo usa la app. */
  privateConfirmed?: boolean;
};

/** El borrador de una versión: copia del viaje desde que se crea, editable hasta enviarlo. */
export type Draft = {
  planId: string;
  version: number;
  /** 1..4, el paso en que se quedó el autor. */
  step: number;
  details: DraftDetails;
  itinerary: DraftDay[];
  selection: DraftSelection[];
  peopleConfirmed: boolean;
  /** El autor tocó el resumen o las categorías: la app no vuelve a proponerlos. */
  summaryTouched: boolean;
  categoriesTouched: boolean;
  city: string;
  country: string;
  timeZone: string;
  updatedAt: Date;
  /** «Solicitar la insignia "Plan probado"» con esta versión. Sin la clave, no la pide. */
  badgeRequested?: boolean;
};

/** Nivel de precio por el coste estimado en euros; sin coste, nada hasta que el autor lo ponga. */
export function priceLevelOf(costEur: number | null): string | null {
  if (costEur === null) return null;
  if (costEur <= 0) return "gratis";
  if (costEur < 15) return "€";
  if (costEur < 40) return "€€";
  return "€€€";
}

export type TripStopInput = {
  id: string;
  dayNumber: number;
  position: number;
  name: string;
  lat: number;
  lng: number;
  startTime: string | null;
  durationMinutes: number | null;
  /** La nota no es del viaje: la escribe el autor en el plan. */
  travelToNext: Omit<TravelToNext, "note"> | null;
  /** En euros. */
  estimatedCost: number | null;
};

const clampDuration = (minutes: number | null): number | null =>
  minutes === null ? null : Math.min(300, Math.max(10, Math.round(minutes)));

const clampTravel = (
  travel: TripStopInput["travelToNext"],
  note: string | null,
): TravelToNext | null =>
  travel === null
    ? null
    : { mode: travel.mode, minutes: Math.min(120, Math.max(1, Math.round(travel.minutes))), note };

/**
 * Los días del plan a partir de las paradas del viaje: solo los días con paradas, seguidos desde el
 * 1 (un plan se copia en días consecutivos). Lo que ya escribió el autor de una parada que sigue
 * (`previous`, por la parada del viaje) se conserva con su mismo id; lo que viene del viaje (hora,
 * duración, nombre, lugar y traslado) se rehace.
 */
export function itineraryFromTrip(
  stops: TripStopInput[],
  previous: DraftStop[],
  newId: () => string,
): DraftDay[] {
  const before = new Map(
    previous.flatMap((s) => (s.sourceStopId === null ? [] : [[s.sourceStopId, s] as const])),
  );
  const ordered = [...stops].sort((a, b) => a.dayNumber - b.dayNumber || a.position - b.position);
  const dayNumbers = [...new Set(ordered.map((s) => s.dayNumber))];
  return dayNumbers.map((dayNumber, index) => ({
    day: index + 1,
    title: `Día ${String(index + 1)}`,
    excursion: null,
    stops: ordered
      .filter((s) => s.dayNumber === dayNumber)
      .map((s) => {
        const kept = before.get(s.id);
        return {
          id: kept?.id ?? newId(),
          sourceStopId: s.id,
          time: s.startTime,
          durationMinutes: clampDuration(s.durationMinutes),
          name: s.name.slice(0, 120),
          kind: kept?.kind ?? "",
          neighborhood: kept?.neighborhood ?? "",
          lat: s.lat,
          lng: s.lng,
          priceLevel: kept?.priceLevel ?? priceLevelOf(s.estimatedCost),
          isHiddenGem: kept?.isHiddenGem ?? false,
          whatToDo: kept?.whatToDo ?? "",
          tip: kept?.tip ?? null,
          travelToNext: clampTravel(s.travelToNext, kept?.travelToNext?.note ?? null),
          sources: kept?.sources ?? [],
          originStopId: kept?.originStopId ?? null,
        };
      }),
  }));
}

export const stopsOf = (itinerary: DraftDay[]): DraftStop[] => itinerary.flatMap((d) => d.stops);

/** Un medio de una versión con lo justo para saber si su selección lo elige. */
export type SelectableMedia = { id: string; stopId: string | null; sourceMediaId?: string | null };

/**
 * Los medios de una versión que su selección elige: los del plan, por su id; los del viaje, la
 * copia de esa foto o vídeo en esa parada. Lo que no está en la selección no sale (sin selección,
 * nada): así una fila que debía retirarse y no se pudo nunca se enseña.
 */
export function selectedMedia<T extends SelectableMedia>(
  selection: DraftSelection[],
  rows: T[],
): T[] {
  const own = new Set(
    selection.flatMap((s) => (s.source.kind === "plan" ? [s.source.mediaId] : [])),
  );
  const copies = new Set(
    selection.flatMap((s) => (s.source.kind === "trip" ? [`${s.stopId}#${s.source.mediaId}`] : [])),
  );
  return rows.filter(
    (m) =>
      own.has(m.id) ||
      (typeof m.sourceMediaId === "string" && copies.has(`${m.stopId ?? ""}#${m.sourceMediaId}`)),
  );
}

/** Lo que falta para enviar a revisión: vacío si se puede. Los ids de parada van en el texto. */
export function submitProblems(draft: Draft, confirmed: boolean): string[] {
  const missing: string[] = [];
  const { details } = draft;
  if (details.title.length < MIN_TITLE) missing.push("title");
  if (details.summary.length < MIN_SUMMARY) missing.push("summary");
  if (details.categories.length === 0) missing.push("categories");
  const stops = stopsOf(draft.itinerary);
  if (stops.length === 0) missing.push("stops");
  for (const d of draft.itinerary)
    if (d.stops.length === 0) missing.push(`day:${String(d.day)}:stops`);
  for (const s of stops) {
    if (s.name.length === 0) missing.push(`stop:${s.id}:name`);
    if (s.time === null) missing.push(`stop:${s.id}:time`);
    if (s.lat === null || s.lng === null) missing.push(`stop:${s.id}:coordinates`);
    if (s.priceLevel === null) missing.push(`stop:${s.id}:priceLevel`);
  }
  if (!confirmed) missing.push("confirmed");
  return missing;
}

/** La versión que se envía: un borrador que ya cumple las reglas, sin campos vacíos de más. */
export function versionOf(draft: Draft, now: Date): PlanVersion {
  const itinerary: PlanDay[] = draft.itinerary.map((d) => ({
    day: d.day,
    title: d.title,
    excursion: d.excursion,
    stops: d.stops.map((s): PlanStop => ({
      id: s.id,
      time: s.time as string,
      durationMinutes: s.durationMinutes ?? DEFAULT_DURATION_MINUTES,
      name: s.name,
      kind: s.kind,
      neighborhood: s.neighborhood,
      lat: s.lat as number,
      lng: s.lng as number,
      priceLevel: s.priceLevel as string,
      isHiddenGem: s.isHiddenGem,
      whatToDo: s.whatToDo,
      tip: s.tip,
      travelToNext: s.travelToNext,
      sources: s.sources,
      // Una parada nueva empieza su linaje con su propio id.
      originStopId: lineageOf(s),
    })),
  }));
  return {
    planId: draft.planId,
    version: draft.version,
    state: "in_review",
    title: draft.details.title,
    city: draft.city,
    country: draft.country,
    timeZone: draft.timeZone,
    summary: draft.details.summary,
    forWhom: draft.details.forWhom,
    categories: draft.details.categories,
    pace: draft.details.pace ?? "medio",
    bestTime: draft.details.bestTime,
    budgetPerDayEur: draft.details.budgetPerDayEur,
    tips: draft.details.tips,
    checkedOn: null,
    itinerary,
    createdAt: now,
    publishedAt: null,
    ...(draft.badgeRequested === true ? { badgeRequested: true } : {}),
  };
}

/**
 * El borrador de la versión siguiente: el contenido de una versión ya publicada, con paradas nuevas
 * que conservan su linaje (`originStopId`).
 */
export function draftFromVersion(
  version: PlanVersion,
  next: number,
  sourceOf: Map<string, string>,
  newId: () => string,
  now: Date,
): { draft: Draft; stopIds: Map<string, string> } {
  const stopIds = new Map<string, string>();
  const itinerary: DraftDay[] = version.itinerary.map((d) => ({
    day: d.day,
    title: d.title,
    excursion: d.excursion,
    stops: d.stops.map((s) => {
      const id = newId();
      stopIds.set(s.id, id);
      return {
        id,
        sourceStopId: sourceOf.get(s.id) ?? null,
        time: s.time,
        durationMinutes: s.durationMinutes,
        name: s.name,
        kind: s.kind,
        neighborhood: s.neighborhood,
        lat: s.lat,
        lng: s.lng,
        priceLevel: s.priceLevel,
        isHiddenGem: s.isHiddenGem,
        whatToDo: s.whatToDo,
        tip: s.tip,
        travelToNext: s.travelToNext,
        sources: s.sources,
        originStopId: lineageOf(s),
      };
    }),
  }));
  return {
    stopIds,
    draft: {
      planId: version.planId,
      version: next,
      step: 1,
      details: {
        title: version.title,
        summary: version.summary,
        categories: version.categories,
        forWhom: version.forWhom,
        pace: version.pace,
        bestTime: version.bestTime,
        budgetPerDayEur: version.budgetPerDayEur,
        tips: version.tips,
      },
      itinerary,
      selection: [],
      peopleConfirmed: false,
      summaryTouched: false,
      categoriesTouched: false,
      city: version.city,
      country: version.country,
      timeZone: version.timeZone,
      updatedAt: now,
    },
  };
}
