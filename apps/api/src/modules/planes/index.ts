import type { OpenAPIHono } from "@hono/zod-openapi";
import { registerPlanesDraftRoutes, type PlanesDraftRoutesDeps } from "./http/routes.js";
import { registerPlanesReviewRoutes, type PlanesReviewRoutesDeps } from "./http/review-routes.js";
import { registerPlanesAccount, type PlanesAccountDeps } from "./application/cleanup.js";
import { registerPlanesUseRoutes, type PlanesUseRoutesDeps } from "./http/use-routes.js";
import { registerPlanesPublicRoutes, type PlanesPublicRoutesDeps } from "./http/public-routes.js";
import { registerPlanesCommunity } from "./application/moderation.js";

export type { PlanRepository } from "./application/plan-repository.js";
export type { SearchIndex, SearchDocument } from "./application/search-index.js";
export type {
  AuthorNames,
  EditableTrip,
  HiddenCreators,
  PlacedBy,
  ProfileLink as PlanAuthorLink,
  TripForEvidence,
  PlanMediaFile,
  PlanMediaItem,
  PlanMediaReader,
  PlanMediaRow,
  PlanMediaWriter,
  SavedPlans,
  StopToCopy,
  TripBudget,
  TripForPlan,
  TripMediaPicker,
  TripSource,
  TripTarget,
  UploadedMedia,
} from "./application/ports.js";
export { APP_AUTHOR_NAME } from "./application/ports.js";
export type { MediaRemovedAccountDeleted, PlanDeleted } from "./domain/events.js";
export type {
  BadgeDenied,
  BadgeGranted,
  PlanApproved,
  PlanEvent,
  PlanRejected,
} from "./domain/review.js";
export {
  creatorRating,
  removeMediaBySource,
  removePlan,
  removePlanMedia,
  revokeBadge,
  type ModerationDeps,
  type TouchedPlan,
} from "./application/moderation.js";
export {
  deleteAccountPlans,
  registerPlanesAccountMedia,
  removeAccountMedia,
  type AccountMediaDeps,
} from "./application/cleanup.js";
export {
  isReviewer,
  planFacts,
  planHasMedia,
  planStopName,
  plansUsedInTrip,
} from "./application/community-facts.js";
export {
  creatorStats,
  getPublicPlan,
  type CreatorStats,
  type PublicPlanDeps,
} from "./application/public-use-cases.js";
export { seedPlans, type PlanFile, type SeedResult } from "./scripts/seed-plans.js";
export {
  setReviewer,
  type ProfileDirectory,
  type SetReviewerDeps,
} from "./scripts/set-reviewer.js";
export { reindexPlan } from "./application/reindex.js";
export { PLANES_RATE_POLICIES } from "./http/public-routes.js";
export { InMemoryPlanRepository } from "./infrastructure/in-memory-plan-repository.js";
export { DrizzlePlanRepository } from "./infrastructure/drizzle-plan-repository.js";
export { InMemorySearchIndex } from "./infrastructure/in-memory-search-index.js";
export { PostgresSearchIndex } from "./infrastructure/postgres-search-index.js";

export type PlanesRoutesDeps = PlanesPublicRoutesDeps &
  PlanesDraftRoutesDeps &
  PlanesReviewRoutesDeps &
  PlanesUseRoutesDeps &
  Pick<PlanesAccountDeps, "dataExport" | "logger" | "tripAuthors">;

/**
 * Rutas de `planes`: lectura pública, mis planes, revisión y usar un plan. Engancha también el
 * borrado de cuenta y de viaje y la copia de la nota (`comunidad.PlanRatingChanged`).
 */
export function registerPlanesRoutes(app: OpenAPIHono, deps: PlanesRoutesDeps): void {
  registerPlanesPublicRoutes(app, deps);
  registerPlanesDraftRoutes(app, deps);
  registerPlanesReviewRoutes(app, deps);
  registerPlanesUseRoutes(app, deps);
  registerPlanesAccount(deps);
  registerPlanesCommunity(deps);
}
