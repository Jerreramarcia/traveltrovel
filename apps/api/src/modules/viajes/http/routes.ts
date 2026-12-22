import {
  archiveTripRoute,
  createStopRoute,
  createTripRoute,
  deleteStopRoute,
  deleteTripRoute,
  getTripRoute,
  listTripsRoute,
  moveStopRoute,
  patchStopRoute,
  patchTripRoute,
  reopenTripRoute,
  type Trip as TripResponse,
  type TripSummary,
} from "@app/contracts";
import { addDays, daysBetween } from "@app/shared";
import type { OpenAPIHono } from "@hono/zod-openapi";
import { requireAuth, type AuthenticatedUser } from "../../../platform/auth-middleware.js";
import type { DataExportRegistry } from "../../../platform/data-export.js";
import type { EventBus } from "../../../platform/events.js";
import type { AccountDeleted, AuthProvider } from "../../identidad/index.js";
import type { TimeZoneLookup, TravelTimeEstimator } from "../../lugares/index.js";
import { currentProfile, requireProfile, type EnsureProfileDeps } from "../../perfil/index.js";
import type { Stop } from "../domain/trip.js";
import { registerTripExport } from "../application/trip-export.js";
import { addStop, deleteStop, moveStopTo, updateStop } from "../application/stop-use-cases.js";
import type { TripMembership } from "../application/trip-membership.js";
import type { TripRepository } from "../application/trip-repository.js";
import {
  archiveTrip,
  createTrip,
  deleteTrip,
  getTrip,
  listTrips,
  reopenTrip,
  updateTrip,
  type TripDetails,
  type TripOverview,
} from "../application/trip-use-cases.js";

export type ViajesRoutesDeps = {
  repo: TripRepository;
  /** Quién es miembro de cada viaje y con qué rol (lo implementa `grupo`; se conecta en `app.ts`). */
  membership: TripMembership;
  timeZones: TimeZoneLookup;
  /** Calcula el traslado entre paradas consecutivas. */
  estimator: TravelTimeEstimator;
  auth: AuthProvider;
  events: EventBus;
  /** Aquí registra `viajes` su sección de la descarga de datos. */
  dataExport: DataExportRegistry;
  /** Para `requireProfile`. */
  profileDeps: EnsureProfileDeps;
  /** Reloj inyectable para los tests; por defecto, la hora real. */
  now?: () => Date;
};

function summaryOf({ trip, status, role, stopCount }: TripOverview): TripSummary {
  return {
    id: trip.id,
    name: trip.name,
    destination: trip.destination,
    timeZone: trip.timeZone,
    startDate: trip.startDate,
    endDate: trip.endDate,
    status,
    archived: trip.archivedAt !== null,
    dayCount: daysBetween(trip.startDate, trip.endDate) + 1,
    stopCount,
    myRole: role,
  };
}

const stopOf = (stop: Stop) => ({
  id: stop.id,
  dayNumber: stop.dayNumber,
  position: stop.position,
  place: stop.place,
  startTime: stop.startTime,
  durationMinutes: stop.durationMinutes,
  estimatedCost: stop.estimatedCost,
  notes: stop.notes,
  travelFromPrevious: stop.travelFromPrevious,
});

function tripOf({ trip, status, role, stops }: TripDetails): TripResponse {
  const summary = summaryOf({ trip, status, role, stopCount: stops.length });
  return {
    ...summary,
    days: Array.from({ length: summary.dayCount }, (_, index) => {
      const dayNumber = index + 1;
      return {
        dayNumber,
        date: addDays(trip.startDate, index),
        stops: stops.filter((s) => s.dayNumber === dayNumber).map(stopOf),
      };
    }),
  };
}

export function registerViajesRoutes(app: OpenAPIHono, deps: ViajesRoutesDeps): void {
  const useCaseDeps = {
    repo: deps.repo,
    membership: deps.membership,
    events: deps.events,
    timeZones: deps.timeZones,
    estimator: deps.estimator,
    now: deps.now ?? (() => new Date()),
  };

  registerTripExport(deps.dataExport, { repo: deps.repo, membership: deps.membership });
  // Al borrar la cuenta se borran sus viajes y paradas.
  deps.events.subscribe<AccountDeleted>("identidad.AccountDeleted", async (event) => {
    await deps.repo.deleteByOwner(event.profileId);
  });

  const verify = async (token: string): Promise<AuthenticatedUser | null> => {
    const result = await deps.auth.verifyAccessToken(token);
    return result.ok
      ? {
          authId: result.value.authId,
          email: result.value.email,
          emailVerified: result.value.emailVerified,
        }
      : null;
  };
  app.use("/v1/viajes/*", requireAuth(verify), requireProfile(deps.profileDeps));

  app.openapi(listTripsRoute, async (c) => {
    const trips = await listTrips(useCaseDeps, currentProfile(c).id);
    return c.json({ trips: trips.map(summaryOf) }, 200);
  });

  app.openapi(createTripRoute, async (c) => {
    const { created, ...details } = await createTrip(
      useCaseDeps,
      currentProfile(c).id,
      c.req.valid("json"),
    );
    return c.json(tripOf(details), created ? 201 : 200);
  });

  app.openapi(getTripRoute, async (c) => {
    const { tripId } = c.req.valid("param");
    return c.json(tripOf(await getTrip(useCaseDeps, currentProfile(c).id, tripId)), 200);
  });

  app.openapi(patchTripRoute, async (c) => {
    const { tripId } = c.req.valid("param");
    const patch = c.req.valid("json");
    return c.json(tripOf(await updateTrip(useCaseDeps, currentProfile(c).id, tripId, patch)), 200);
  });

  app.openapi(deleteTripRoute, async (c) => {
    const { tripId } = c.req.valid("param");
    await deleteTrip(useCaseDeps, currentProfile(c).id, tripId);
    return c.body(null, 204);
  });

  app.openapi(archiveTripRoute, async (c) => {
    const { tripId } = c.req.valid("param");
    return c.json(tripOf(await archiveTrip(useCaseDeps, currentProfile(c).id, tripId)), 200);
  });

  app.openapi(reopenTripRoute, async (c) => {
    const { tripId } = c.req.valid("param");
    return c.json(tripOf(await reopenTrip(useCaseDeps, currentProfile(c).id, tripId)), 200);
  });

  app.openapi(createStopRoute, async (c) => {
    const { tripId } = c.req.valid("param");
    const input = c.req.valid("json");
    return c.json(tripOf(await addStop(useCaseDeps, currentProfile(c).id, tripId, input)), 201);
  });

  app.openapi(patchStopRoute, async (c) => {
    const { tripId, stopId } = c.req.valid("param");
    const patch = c.req.valid("json");
    const details = await updateStop(useCaseDeps, currentProfile(c).id, tripId, stopId, patch);
    return c.json(tripOf(details), 200);
  });

  app.openapi(deleteStopRoute, async (c) => {
    const { tripId, stopId } = c.req.valid("param");
    const details = await deleteStop(useCaseDeps, currentProfile(c).id, tripId, stopId);
    return c.json(tripOf(details), 200);
  });

  app.openapi(moveStopRoute, async (c) => {
    const { tripId, stopId } = c.req.valid("param");
    const target = c.req.valid("json");
    const details = await moveStopTo(useCaseDeps, currentProfile(c).id, tripId, stopId, target);
    return c.json(tripOf(details), 200);
  });
}
