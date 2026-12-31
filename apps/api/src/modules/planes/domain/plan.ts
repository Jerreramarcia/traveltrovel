/** `removed`: retirado por moderación; solo vuelve con una versión nueva aprobada. */
export type PlanStatus = "draft" | "in_review" | "published" | "rejected" | "hidden" | "removed";
export type PlanVersionState = "draft" | "in_review" | "published" | "rejected";
export type AuthorKind = "app" | "profile";
export type PlanDurationFilter = "1" | "2" | "3" | "4+";

export type TravelToNext = {
  mode: string;
  minutes: number;
  /** «Cómo llegar a la siguiente», escrito por el autor. */
  note: string | null;
};
export type Excursion = { destination: string; mode: string; minutesOneWay: number; why: string };

/** Parada de una versión. `sources` se guarda para comprobar el plan y nunca sale al público. */
export type PlanStop = {
  id: string;
  time: string;
  durationMinutes: number;
  name: string;
  kind: string;
  neighborhood: string;
  lat: number;
  lng: number;
  priceLevel: string;
  isHiddenGem: boolean;
  whatToDo: string;
  tip: string | null;
  travelToNext: TravelToNext | null;
  sources: string[];
  /**
   * La misma parada en todas las versiones: el id que tuvo al crearse. Las paradas copiadas a un
   * viaje y los lugares guardados se refieren a ella por este id. Sin valor (paradas de antes de
   * la migración 0025), es la propia parada: usar `lineageOf`.
   */
  originStopId?: string | null;
};

/** El id de linaje de una parada: el de la parada de la que sale, o el suyo si es la primera. */
export const lineageOf = (stop: { id: string; originStopId?: string | null }): string =>
  stop.originStopId ?? stop.id;

export type PlanDay = {
  day: number;
  title: string;
  excursion: Excursion | null;
  stops: PlanStop[];
};

/** Una versión de un plan: la aprobada (`published`) no cambia nunca. */
export type PlanVersion = {
  planId: string;
  version: number;
  state: PlanVersionState;
  title: string;
  city: string;
  /** ISO 3166-1 alfa-2. */
  country: string;
  timeZone: string;
  summary: string;
  forWhom: string;
  categories: string[];
  pace: string;
  bestTime: string;
  budgetPerDayEur: number | null;
  tips: string[];
  /** `YYYY-MM-DD`. */
  checkedOn: string | null;
  itinerary: PlanDay[];
  createdAt: Date;
  publishedAt: Date | null;
  /** El autor pidió «Plan probado» con esta versión. Sin la clave, no la pidió. */
  badgeRequested?: boolean;
};

export type Plan = {
  id: string;
  authorKind: AuthorKind;
  /** `null` en los planes de la app y si la cuenta se borró. */
  authorProfileId: string | null;
  /** Solo los planes de partida. */
  slug: string | null;
  status: PlanStatus;
  /** Versión que ve el público; `null` mientras no se ha aprobado ninguna. */
  publishedVersion: number | null;
  /** La versión en curso: la publicada o la siguiente, en borrador o en revisión. */
  currentVersion: number;
  featured: boolean;
  uses: number;
  sourceTripId: string | null;
  createdAt: Date;
  updatedAt: Date;
  /** Cuándo lo ocultó su autor; sin valor mientras no está oculto. */
  hiddenAt?: Date | null;
  /**
   * «Plan probado», con la revisora que la dio y cuándo. Sin las claves, no la tiene (así un plan
   * sin insignia es igual que antes de la fase 6b).
   */
  verified?: boolean;
  verifiedBy?: string | null;
  verifiedAt?: Date | null;
  /**
   * Copia de la nota de `comunidad` (`PlanRatingChanged`): media sin redondear y número de reseñas
   * visibles. Sin las claves, sin reseñas. `update` no la escribe: solo `setRating`.
   */
  ratingAvg?: number | null;
  ratingCount?: number;
  /** Cuándo y por qué lo retiró la moderación; sin valor mientras no está retirado. */
  removedAt?: Date | null;
  removedReason?: string | null;
};

/**
 * El plan sin las claves de la fase 6b que no tienen valor: así se guarda en memoria y así lo lee
 * Postgres, y un plan sin insignia, sin nota y sin retirar es igual que antes de guardarlo.
 */
export function compactPlan(plan: Plan): Plan {
  const {
    hiddenAt,
    verified,
    verifiedBy,
    verifiedAt,
    ratingAvg,
    ratingCount,
    removedAt,
    removedReason,
    ...rest
  } = plan;
  const rated = (ratingCount ?? 0) > 0 || (ratingAvg ?? null) !== null;
  return {
    ...rest,
    ...(hiddenAt ? { hiddenAt } : {}),
    ...(verified === true ? { verified } : {}),
    ...(verifiedBy ? { verifiedBy } : {}),
    ...(verifiedAt ? { verifiedAt } : {}),
    ...(rated ? { ratingAvg: ratingAvg ?? null, ratingCount: ratingCount ?? 0 } : {}),
    ...(removedAt ? { removedAt } : {}),
    ...(removedReason ? { removedReason } : {}),
  };
}

/** La nota de un plan: media (sin redondear) y número de reseñas visibles. */
export const ratingOf = (plan: Plan): { average: number | null; count: number } => ({
  average: plan.ratingAvg ?? null,
  count: plan.ratingCount ?? 0,
});

/** Lo que enseña una tarjeta de plan: la versión publicada, resumida. */
export type PlanSummaryRow = {
  plan: Plan;
  version: {
    version: number;
    title: string;
    city: string;
    country: string;
    categories: string[];
    days: number;
    stops: number;
  };
};

/**
 * ¿Entra el plan en la lectura pública (lista, búsqueda, ficha y medios)? Si tiene una versión
 * aprobada, su autor no lo ha ocultado y la moderación no lo ha retirado. Una versión siguiente en
 * curso (borrador, en revisión o rechazada) no lo quita: la publicada sigue a la vista.
 */
export const isPublic = (plan: Plan): boolean =>
  plan.publishedVersion !== null && plan.status !== "hidden" && plan.status !== "removed";

/**
 * Oculto por su autor o retirado por moderación: fuera de la lectura pública, pero su autor y quien
 * lo guardó lo siguen viendo (con el aviso de la 6a).
 */
export const isWithdrawn = (plan: Plan): boolean =>
  plan.status === "hidden" || plan.status === "removed";

/** Días que tiene un plan (la duración de los filtros): `"4+"` son cuatro o más. */
export const matchesDuration = (days: number, duration: PlanDurationFilter): boolean =>
  duration === "4+" ? days >= 4 : days === Number(duration);
