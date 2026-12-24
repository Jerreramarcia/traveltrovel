import type { OpenAPIHono } from "@hono/zod-openapi";
import { registerPlanesDraftRoutes, type PlanesDraftRoutesDeps } from "./http/routes.js";
import { registerPlanesReviewRoutes, type PlanesReviewRoutesDeps } from "./http/review-routes.js";
import { registerPlanesPublicRoutes, type PlanesPublicRoutesDeps } from "./http/public-routes.js";

export type { PlanRepository } from "./application/plan-repository.js";
export type { SearchIndex, SearchDocument } from "./application/search-index.js";
export type {
  AuthorNames,
  PlanMediaFile,
  PlanMediaItem,
  PlanMediaReader,
  PlanMediaRow,
  PlanMediaWriter,
  SavedPlans,
  TripBudget,
  TripForPlan,
  TripMediaPicker,
  TripSource,
} from "./application/ports.js";
export { APP_AUTHOR_NAME, noSavedPlans } from "./application/ports.js";
export type { PlanApproved, PlanEvent, PlanRejected } from "./domain/review.js";
export { reindexPlan } from "./application/reindex.js";
export { PLANES_RATE_POLICIES } from "./http/public-routes.js";
export { InMemoryPlanRepository } from "./infrastructure/in-memory-plan-repository.js";
export { DrizzlePlanRepository } from "./infrastructure/drizzle-plan-repository.js";
export { InMemorySearchIndex } from "./infrastructure/in-memory-search-index.js";
export { PostgresSearchIndex } from "./infrastructure/postgres-search-index.js";

export type PlanesRoutesDeps = PlanesPublicRoutesDeps &
  PlanesDraftRoutesDeps &
  PlanesReviewRoutesDeps;

/** Rutas de `planes`: lectura pública, mis planes y revisión. */
export function registerPlanesRoutes(app: OpenAPIHono, deps: PlanesRoutesDeps): void {
  registerPlanesPublicRoutes(app, deps);
  registerPlanesDraftRoutes(app, deps);
  registerPlanesReviewRoutes(app, deps);
}
