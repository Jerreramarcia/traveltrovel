import type { PublicListSummary } from "@app/contracts";
import { isSaved, publicListsOf, type SavedUseCaseDeps } from "./application/use-cases.js";

export type { SavedRepository } from "./application/saved-repository.js";
export type {
  ListOwner,
  ListOwners,
  PlanCard,
  PlanSource,
  PlanStopCard,
  TripMembers,
} from "./application/ports.js";
export {
  GUARDADOS_RATE_POLICIES,
  registerGuardadosRoutes,
  type GuardadosRoutesDeps,
} from "./http/routes.js";
export { InMemorySavedRepository } from "./infrastructure/in-memory-saved-repository.js";
export { DrizzleSavedRepository } from "./infrastructure/drizzle-saved-repository.js";

/** Lo que `planes` pregunta (su puerto `SavedPlans`, sin importarlo) sobre el repositorio de `guardados`. */
export function createSavedPlans(deps: Pick<SavedUseCaseDeps, "repo">): {
  isSaved(profileId: string, planId: string): Promise<boolean>;
} {
  return { isSaved: (profileId, planId) => isSaved(deps, profileId, planId) };
}

/** Las listas públicas de una persona (el puerto `PublicLists` de `perfil`, sin importarlo). */
export function createPublicLists(deps: Pick<SavedUseCaseDeps, "repo" | "plans">): {
  of(profileId: string): Promise<PublicListSummary[]>;
} {
  return { of: (profileId) => publicListsOf(deps, profileId) };
}
