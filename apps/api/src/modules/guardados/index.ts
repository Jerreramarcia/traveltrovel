import { isSaved, type SavedUseCaseDeps } from "./application/use-cases.js";

export type { SavedRepository } from "./application/saved-repository.js";
export type { PlanCard, PlanSource, PlanStopCard, TripMembers } from "./application/ports.js";
export { registerGuardadosRoutes, type GuardadosRoutesDeps } from "./http/routes.js";
export { InMemorySavedRepository } from "./infrastructure/in-memory-saved-repository.js";
export { DrizzleSavedRepository } from "./infrastructure/drizzle-saved-repository.js";

/** Lo que `planes` pregunta (su puerto `SavedPlans`, sin importarlo) sobre el repositorio de `guardados`. */
export function createSavedPlans(deps: Pick<SavedUseCaseDeps, "repo">): {
  isSaved(profileId: string, planId: string): Promise<boolean>;
} {
  return { isSaved: (profileId, planId) => isSaved(deps, profileId, planId) };
}
