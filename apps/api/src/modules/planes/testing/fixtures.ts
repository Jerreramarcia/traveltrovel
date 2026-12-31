import type { Draft, DraftStop } from "../domain/draft.js";
import type { Plan, PlanDay, PlanStop, PlanVersion } from "../domain/plan.js";

/** Prefijo de los ids de las baterías contra Postgres: la base real se comparte y solo se borra esto. */
export const TEST_PLAN_ID_PREFIX = "00000000-0000-7000-8d05-";

const NOW = new Date("2026-12-20T10:00:00.000Z");
let counter = 0;
export const nextTestId = (): string =>
  `${TEST_PLAN_ID_PREFIX}${String(++counter).padStart(12, "0")}`;

export function newStop(overrides: Partial<PlanStop> = {}): PlanStop {
  const id = overrides.id ?? nextTestId();
  return {
    id,
    // Una parada nueva empieza su linaje con su propio id (`nextVersion` lo conserva).
    originStopId: id,
    time: "09:30",
    durationMinutes: 60,
    name: "Mosteiro dos Jerónimos",
    kind: "monumento",
    neighborhood: "Belém",
    lat: 38.69776,
    lng: -9.20662,
    priceLevel: "€€",
    isHiddenGem: false,
    whatToDo: "Empieza por el claustro, dos pisos de piedra labrada.",
    tip: "Cierra los lunes.",
    travelToNext: { mode: "a pie", minutes: 5, note: "Por la ribera" },
    sources: ["https://pt.wikipedia.org/wiki/Mosteiro_dos_Jer%C3%B3nimos"],
    ...overrides,
  };
}

export type PlanSpec = {
  id?: string;
  title: string;
  city: string;
  country?: string;
  /** Nombres de las paradas del primer día; los demás días llevan una parada genérica. */
  stopNames?: string[];
  days?: number;
  categories?: string[];
  summary?: string;
  status?: Plan["status"];
  featured?: boolean;
  uses?: number;
  authorKind?: Plan["authorKind"];
  authorProfileId?: string | null;
  publishedVersion?: number | null;
  currentVersion?: number;
  sourceTripId?: string | null;
  slug?: string | null;
  publishedAt?: Date;
  withExcursion?: boolean;
  verified?: boolean;
  ratingAvg?: number | null;
  ratingCount?: number;
};

/** Un plan publicado (versión 1) con sus días y paradas; `status` y demás se cambian al pedirlo. */
export function buildPlan(spec: PlanSpec): { plan: Plan; versions: PlanVersion[] } {
  const id = spec.id ?? nextTestId();
  const dayCount = spec.days ?? 3;
  const names = spec.stopNames ?? ["Mosteiro dos Jerónimos", "Torre de Belém", "Tasca do Gordo"];
  const itinerary: PlanDay[] = Array.from({ length: dayCount }, (_, i) => ({
    day: i + 1,
    title: `Día ${String(i + 1)}`,
    excursion:
      i === 0 && spec.withExcursion === true
        ? { destination: "Sintra", mode: "tren", minutesOneWay: 40, why: "Palacios entre bosques." }
        : null,
    stops: (i === 0 ? names : [`Parada del día ${String(i + 1)}`]).map((name, n) =>
      newStop({ name, time: `${String(9 + n).padStart(2, "0")}:00` }),
    ),
  }));
  const status = spec.status ?? "published";
  const publishedVersion =
    spec.publishedVersion !== undefined
      ? spec.publishedVersion
      : status === "published" || status === "hidden"
        ? 1
        : null;
  const version: PlanVersion = {
    planId: id,
    version: 1,
    state: publishedVersion === 1 ? "published" : status === "in_review" ? "in_review" : "draft",
    title: spec.title,
    city: spec.city,
    country: spec.country ?? "PT",
    timeZone: "Europe/Lisbon",
    summary: spec.summary ?? "Un recorrido sin prisas por los barrios de siempre.",
    forWhom: "Para quien visita la ciudad por primera vez.",
    categories: spec.categories ?? ["cultura", "a-pie"],
    pace: "medio",
    bestTime: "De marzo a junio.",
    budgetPerDayEur: 75,
    tips: ["Lleva calzado cómodo.", "Compra las entradas en línea.", "Evita los lunes."],
    checkedOn: "2026-12-23",
    itinerary,
    createdAt: NOW,
    publishedAt: publishedVersion === 1 ? (spec.publishedAt ?? NOW) : null,
  };
  const plan: Plan = {
    id,
    authorKind: spec.authorKind ?? "app",
    authorProfileId: spec.authorProfileId ?? null,
    slug: spec.slug ?? null,
    status,
    publishedVersion,
    currentVersion: spec.currentVersion ?? 1,
    featured: spec.featured ?? false,
    uses: spec.uses ?? 0,
    sourceTripId: spec.sourceTripId ?? null,
    createdAt: NOW,
    updatedAt: NOW,
    ...(spec.verified === true ? { verified: true } : {}),
    ...(spec.ratingCount === undefined
      ? {}
      : { ratingAvg: spec.ratingAvg ?? null, ratingCount: spec.ratingCount }),
  };
  return { plan, versions: [version] };
}

/** Una versión siguiente (borrador) de un plan ya construido. */
export function nextVersion(base: PlanVersion, overrides: Partial<PlanVersion> = {}): PlanVersion {
  const version = base.version + 1;
  return {
    ...base,
    version,
    state: "draft",
    publishedAt: null,
    itinerary: base.itinerary.map((d) => ({
      ...d,
      stops: d.stops.map((s) => ({ ...s, id: nextTestId() })),
    })),
    ...overrides,
  };
}

/** Un borrador completo (se puede enviar tal cual) de un plan con una parada por día. */
export function buildDraft(planId: string, overrides: Partial<Draft> = {}): Draft {
  const stop = (n: number): DraftStop => ({
    id: nextTestId(),
    sourceStopId: nextTestId(),
    time: `${String(9 + n).padStart(2, "0")}:00`,
    durationMinutes: 60,
    name: `Parada ${String(n + 1)}`,
    kind: "monumento",
    neighborhood: "Alfama",
    lat: 38.7 + n / 100,
    lng: -9.1,
    priceLevel: "€",
    isHiddenGem: false,
    whatToDo: "Paseo tranquilo.",
    tip: null,
    travelToNext: null,
    sources: [],
  });
  return {
    planId,
    version: 1,
    step: 2,
    details: {
      title: "Lisboa a mi aire",
      summary: "Tres días entre miradores, tascas y tranvías antiguos.",
      categories: ["cultura"],
      forWhom: "Para quien va por primera vez.",
      pace: "medio",
      bestTime: "De abril a junio.",
      budgetPerDayEur: null,
      tips: ["Lleva calzado cómodo.", "Compra el bono de transporte.", "Madruga."],
    },
    itinerary: [
      { day: 1, title: "Día 1", excursion: null, stops: [stop(0), stop(1)] },
      { day: 2, title: "Día 2", excursion: null, stops: [stop(2)] },
    ],
    selection: [],
    peopleConfirmed: false,
    summaryTouched: false,
    categoriesTouched: false,
    city: "Lisboa",
    country: "",
    timeZone: "Europe/Lisbon",
    updatedAt: NOW,
    ...overrides,
  };
}
