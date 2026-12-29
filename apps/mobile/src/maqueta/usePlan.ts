import type { fixturePlans } from "./planes";
import { addDays, buildTrip } from "./fixtures";
import type { Stop, Trip } from "./types";

// Usar un plan en la maqueta: las opciones, el uso (en un viaje o en uno nuevo) y «Añadir a mi
// día», sobre los viajes en memoria del servidor falso.

type Plan = ReturnType<typeof fixturePlans>[number];
type PlanStop = Plan["itinerary"][number]["stops"][number];

type Handler = (context: {
  params: Record<string, string>;
  body: Record<string, unknown>;
  query: URLSearchParams;
}) => Response;

export type UsePlanDeps = {
  route: (key: string, handler: Handler) => void;
  reply: (status: number, body?: unknown) => Response;
  fail: (status: number, code: string) => Response;
  plans: Plan[];
  trips: Map<string, Trip>;
  /** Guarda el viaje recalculando posiciones y contadores. */
  save: (trip: Trip) => Trip;
  newId: () => string;
  now: Date;
};

// Unos 150 km en grados, como el aviso de la API (aquí basta a ojo).
const MISMATCH_DEGREES = 1.5;

export function registerUsePlan(deps: UsePlanDeps) {
  const { route, reply, fail, plans, trips, save, newId, now } = deps;
  const planOf = (id: string | undefined) => plans.find((plan) => plan.id === id);
  const editable = () =>
    [...trips.values()].filter((trip) => !trip.archived && trip.myRole !== "viewer");

  const startDays = (planDays: number, tripDays: number) =>
    Array.from({ length: Math.max(0, tripDays - planDays + 1) }, (_, index) => index + 1);

  const append = (
    trip: Trip,
    plan: Plan,
    dayNumber: number,
    stops: PlanStop[],
    { alone = false }: { alone?: boolean } = {},
  ): Trip =>
    save({
      ...trip,
      days: trip.days.map((day) =>
        day.dayNumber !== dayNumber
          ? day
          : {
              ...day,
              stops: [
                ...day.stops,
                ...stops.map((stop): Stop => ({
                  id: newId(),
                  dayNumber,
                  position: 0,
                  place: {
                    name: stop.name,
                    address: stop.neighborhood,
                    lat: stop.lat,
                    lng: stop.lng,
                    source: "search",
                    ref: null,
                  },
                  startTime: stop.time,
                  durationMinutes: stop.durationMinutes,
                  estimatedCost: null,
                  notes: stop.whatToDo,
                  travelFromPrevious: null,
                  // Una parada suelta no se lleva la nota del tramo (como la API).
                  travelNote: alone ? null : (stop.travelToNext?.note ?? null),
                  sourcePlan: { planId: plan.id, version: plan.version, stopId: stop.id },
                })),
              ],
            },
      ),
    });

  route("GET /v1/planes/:planId/usar/opciones", ({ params }) => {
    const plan = planOf(params["planId"]);
    if (plan === undefined) return fail(404, "NOT_FOUND");
    const first = plan.itinerary[0]?.stops[0];
    return reply(200, {
      trips: editable().map((trip) => ({
        tripId: trip.id,
        name: trip.name,
        days: trip.dayCount,
        startDays: startDays(plan.itinerary.length, trip.dayCount),
        destinationMismatch:
          first !== undefined &&
          (Math.abs(first.lat - trip.destination.lat) > MISMATCH_DEGREES ||
            Math.abs(first.lng - trip.destination.lng) > MISMATCH_DEGREES),
      })),
    });
  });

  route("POST /v1/planes/:planId/usar", ({ params, body }) => {
    const plan = planOf(params["planId"]);
    if (plan === undefined) return fail(404, "NOT_FOUND");
    const input = body as { trip: { tripId?: string; arrivalDate?: string }; startDay: number };
    let trip = input.trip.tripId === undefined ? undefined : trips.get(input.trip.tripId);
    if (input.trip.arrivalDate !== undefined) {
      const first = plan.itinerary[0]?.stops[0];
      trip = buildTrip(
        {
          id: newId(),
          name: `Viaje a ${plan.city}`,
          destination: {
            name: plan.city,
            address: null,
            lat: first?.lat ?? 0,
            lng: first?.lng ?? 0,
            source: "search",
            ref: null,
          },
          timeZone: plan.timeZone,
          startDate: input.trip.arrivalDate,
          endDate: addDays(input.trip.arrivalDate, plan.itinerary.length - 1),
          archived: false,
          stopsByDay: {},
        },
        now,
      );
    }
    if (trip === undefined) return fail(404, "NOT_FOUND");
    if (!startDays(plan.itinerary.length, trip.dayCount).includes(input.startDay)) {
      return fail(422, "PLAN_DOES_NOT_FIT");
    }
    let next: Trip = {
      ...trip,
      plan: { planId: plan.id, title: plan.title, authorName: plan.author.name },
    };
    for (const day of plan.itinerary) {
      next = append(next, plan, input.startDay + day.day - 1, day.stops);
    }
    return reply(201, { tripId: next.id });
  });

  route("POST /v1/planes/:planId/paradas/:stopId/a-mi-dia", ({ params, body }) => {
    const plan = planOf(params["planId"]);
    const stop = plan?.itinerary.flatMap((day) => day.stops).find((s) => s.id === params["stopId"]);
    const trip = trips.get(String(body["tripId"]));
    if (plan === undefined || stop === undefined || trip === undefined) {
      return fail(404, "NOT_FOUND");
    }
    append(trip, plan, Number(body["dayNumber"]), [stop], { alone: true });
    return reply(201);
  });
}
