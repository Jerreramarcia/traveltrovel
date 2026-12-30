import type { UsePlanInput } from "@app/contracts";
import { DomainError } from "@app/shared";
import { destinationMismatch, startDaysThatFit } from "../domain/fit.js";
import { lineageOf, type PlanDay, type PlanStop, type PlanVersion } from "../domain/plan.js";
import type { PlanRepository } from "./plan-repository.js";
import { authorOf, visiblePublishedVersion } from "./public-use-cases.js";
import type { AuthorNames, SavedPlans, StopToCopy, TripTarget } from "./ports.js";
import { reindexPlan } from "./reindex.js";
import type { SearchIndex } from "./search-index.js";

export type UsePlanDeps = {
  plans: PlanRepository;
  search: SearchIndex;
  saved: SavedPlans;
  authors: AuthorNames;
  /** Los viajes donde meter el plan (los implementa `app.ts` sobre `viajes`). */
  tripUse: TripTarget;
  /** Para lo que falla después de guardar las paradas y no debe romper la petición. */
  errorReporter: { capture(error: unknown): void };
  now(): Date;
};

/** Lo que dura una `Idempotency-Key`. */
const KEY_TTL_MS = 24 * 60 * 60 * 1000;
/** Una clave que sigue sin respuesta pasado esto se da por abandonada (el Worker cayó a medias). */
const KEY_ABANDONED_MS = 2 * 60 * 1000;

const NOTES_MAX = 1000;
const notFound = () => new DomainError("NOT_FOUND", "No encontrado", 404);
const doesNotFit = () => new DomainError("PLAN_DOES_NOT_FIT", "El plan no cabe desde ese día", 422);

/**
 * Las notas de la parada copiada: «qué hacer», el consejo del autor y cómo seguir a la siguiente.
 * Esto último solo tiene sentido con el plan entero: una parada suelta (`alone`) no lo lleva.
 */
function notesOf(stop: PlanStop, alone: boolean): string {
  const parts = [stop.whatToDo.trim()];
  if (stop.tip) parts.push(`Consejo: ${stop.tip.trim()}`);
  if (stop.travelToNext && !alone) {
    parts.push(
      `Después: ${String(stop.travelToNext.minutes)} min (${stop.travelToNext.mode}) hasta la siguiente parada.`,
    );
  }
  return parts
    .filter((p) => p.length > 0)
    .join("\n\n")
    .slice(0, NOTES_MAX);
}

const copyOf = (
  planId: string,
  version: number,
  stop: PlanStop,
  { alone = false }: { alone?: boolean } = {},
): StopToCopy => ({
  name: stop.name,
  address: stop.neighborhood.length > 0 ? stop.neighborhood : null,
  lat: stop.lat,
  lng: stop.lng,
  startTime: stop.time,
  durationMinutes: stop.durationMinutes,
  notes: notesOf(stop, alone),
  travelNote: alone ? null : stop.travelToNext?.note || null,
  // El linaje, no el id de esta versión: así el viaje sigue encontrando las fotos y el consejo de
  // la parada cuando se aprueba una versión nueva del plan.
  source: { planId, version, stopId: lineageOf(stop) },
});

const daysOf = (planId: string, version: PlanVersion): StopToCopy[][] =>
  version.itinerary.map((d: PlanDay) => d.stops.map((s) => copyOf(planId, version.version, s)));

/** La versión publicada que esta persona puede usar: la de un plan público, o la de uno oculto que hizo o guardó. */
async function usableVersion(deps: UsePlanDeps, profileId: string, planId: string) {
  const seen = await visiblePublishedVersion(deps, profileId, planId, true);
  const version = await deps.plans.getVersion(planId, seen.version);
  if (version?.state !== "published") throw notFound();
  return { plan: seen.plan, version };
}

/** Los viajes donde puedo meter el plan, con los días de empezar donde cabe entero. */
export async function useOptions(
  deps: UsePlanDeps,
  profileId: string,
  planId: string,
): Promise<{
  trips: {
    tripId: string;
    name: string;
    days: number;
    startDays: number[];
    destinationMismatch: boolean;
  }[];
}> {
  const { version } = await usableVersion(deps, profileId, planId);
  const planStops = version.itinerary.flatMap((d) => d.stops);
  const trips = await deps.tripUse.editableTrips(profileId);
  return {
    trips: trips.map((t) => ({
      tripId: t.tripId,
      name: t.name,
      days: t.days,
      startDays: startDaysThatFit(version.itinerary.length, t.days),
      destinationMismatch: destinationMismatch(planStops, t.stops),
    })),
  };
}

/**
 * Mete el plan en un viaje mío (organizador o viajero) desde `startDay`, o crea un viaje nuevo
 * con los días del plan que empieza el día de llegada. Un viaje suma 1 a `uses` una sola vez.
 */
export async function usePlan(
  deps: UsePlanDeps,
  profileId: string,
  planId: string,
  input: UsePlanInput,
): Promise<{ tripId: string }> {
  const { plan, version } = await usableVersion(deps, profileId, planId);
  const author = await authorOf(deps, plan);
  const source = { planId, title: version.title, authorName: author.name };
  const days = daysOf(planId, version);

  let tripId: string;
  if ("tripId" in input.trip) {
    tripId = input.trip.tripId;
    // Primero quién soy en el viaje (404 o 403), luego si cabe (422).
    const trip = await deps.tripUse.getEditableTrip(profileId, tripId);
    if (!startDaysThatFit(days.length, trip.days).includes(input.startDay)) throw doesNotFit();
    await deps.tripUse.addStops(profileId, tripId, input.startDay, days, source);
  } else {
    const all = version.itinerary.flatMap((d) => d.stops);
    if (all.length === 0) throw doesNotFit();
    const lat = all.reduce((sum, s) => sum + s.lat, 0) / all.length;
    const lng = all.reduce((sum, s) => sum + s.lng, 0) / all.length;
    const created = await deps.tripUse.createTrip(profileId, {
      name: `Viaje a ${version.city}`.slice(0, 80),
      destinationName: version.city,
      lat,
      lng,
      timeZone: version.timeZone,
      startDate: input.trip.arrivalDate,
      days,
      plan: source,
    });
    tripId = created.tripId;
  }

  // Un uso por viaje: usarlo otra vez en el mismo viaje no suma.
  // Las paradas ya están guardadas: un fallo aquí se avisa, no se devuelve (un reintento las duplicaría).
  try {
    if (await deps.plans.recordUse(planId, tripId)) await reindexPlan(deps, planId);
  } catch (error) {
    deps.errorReporter.capture(error);
  }
  return { tripId };
}

/**
 * `usePlan` con la `Idempotency-Key` de la petición: la misma clave de la misma persona, durante
 * 24 h, devuelve la primera respuesta sin crear nada. Si a los 2 min sigue sin respuesta, se da por
 * abandonada y se vuelve a atender. Sin clave, como siempre.
 */
export async function usePlanOnce(
  deps: UsePlanDeps,
  profileId: string,
  planId: string,
  input: UsePlanInput,
  key: string | undefined,
): Promise<{ tripId: string }> {
  if (key === undefined) return usePlan(deps, profileId, planId, input);
  const now = deps.now();
  const expiredBefore = new Date(now.getTime() - KEY_TTL_MS);
  const abandonedBefore = new Date(now.getTime() - KEY_ABANDONED_MS);
  const claim = await deps.plans.claimUseRequest(
    profileId,
    key,
    now,
    expiredBefore,
    abandonedBefore,
  );
  if (claim.state === "done") return claim.response;
  if (claim.state === "pending") {
    throw new DomainError("ID_CONFLICT", "Esa petición aún se está atendiendo", 409);
  }
  let result: { tripId: string };
  try {
    result = await usePlan(deps, profileId, planId, input);
  } catch (error) {
    await deps.plans.releaseUseRequest(profileId, key).catch((e: unknown) => {
      deps.errorReporter.capture(e);
    });
    throw error;
  }
  // Las paradas ya están guardadas: si no se puede apuntar la respuesta, se avisa y se devuelve.
  try {
    await deps.plans.saveUseResponse(profileId, key, result);
  } catch (error) {
    deps.errorReporter.capture(error);
  }
  return result;
}

/** Copia una parada del plan al final de un día de un viaje mío («Añadir a mi día»). No cuenta como uso. */
export async function addStopToMyDay(
  deps: UsePlanDeps,
  profileId: string,
  planId: string,
  stopId: string,
  target: { tripId: string; dayNumber: number },
): Promise<void> {
  const { version } = await usableVersion(deps, profileId, planId);
  // Por su id o por su linaje: una ficha guardada sin red puede ser de una versión anterior.
  const stops = version.itinerary.flatMap((d) => d.stops);
  const stop = stops.find((s) => s.id === stopId) ?? stops.find((s) => lineageOf(s) === stopId);
  if (!stop) throw notFound();
  const trip = await deps.tripUse.getEditableTrip(profileId, target.tripId);
  if (target.dayNumber < 1 || target.dayNumber > trip.days) {
    throw new DomainError("INVALID_REQUEST", "El día no existe en este viaje", 400);
  }
  await deps.tripUse.addStops(profileId, target.tripId, target.dayNumber, [
    // Lo del tramo es de la secuencia del plan: una parada suelta en otro día no lo lleva.
    [copyOf(planId, version.version, stop, { alone: true })],
  ]);
}
