export type { Stop, StopSourcePlan, Trip, TripSourcePlan } from "./domain/trip.js";
export type { TripDeleted, TripEvent, TripPlanChanged } from "./domain/events.js";
export type { TripRepository } from "./application/trip-repository.js";
export type { TripMembership, TripRole } from "./application/trip-membership.js";
export type { TripExpenses } from "./application/trip-expenses.js";
export { daysInTrip } from "./domain/trip.js";
export { can, loadTrip, type TripAction } from "./application/access.js";
export {
  archiveTrip,
  createTrip,
  deleteTrip,
  getTrip,
  listTrips,
  reopenTrip,
  updateTrip,
  type TripDeps,
} from "./application/trip-use-cases.js";
export {
  addStop,
  deleteStop,
  moveStopTo,
  updateStop,
  withTravel,
  type StopDeps,
} from "./application/stop-use-cases.js";
export {
  addStopsFromPlan,
  createTripFromPlan,
  type CreateTripFromPlanInput,
  type NewStopFromPlan,
  type PlanDayToCopy,
} from "./application/plan-use-cases.js";
export type { StopDeps as TripStopDeps } from "./application/stop-use-cases.js";
export { registerViajesRoutes, type ViajesRoutesDeps } from "./http/routes.js";
export { InMemoryTripRepository } from "./infrastructure/in-memory-trip-repository.js";
export { DrizzleTripRepository } from "./infrastructure/drizzle-trip-repository.js";
