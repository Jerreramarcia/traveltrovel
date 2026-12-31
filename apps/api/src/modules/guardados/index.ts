import type { PublicListSummary } from "@app/contracts";
import {
  hideList,
  isSaved,
  listFacts,
  publicListsOf,
  type SavedUseCaseDeps,
} from "./application/use-cases.js";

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

/**
 * Lo que la moderación de `comunidad` hace con las listas (sin importarlo): saber de quién es, cómo
 * se llama y si es pública, y retirarla («Solo yo» con la marca `moderated_at`).
 */
export function createListModeration(deps: Pick<SavedUseCaseDeps, "repo" | "now">): {
  facts(listId: string): Promise<{ ownerProfileId: string; name: string; visible: boolean } | null>;
  hide(listId: string): Promise<{ ownerProfileId: string; name: string } | null>;
} {
  return { facts: (listId) => listFacts(deps, listId), hide: (listId) => hideList(deps, listId) };
}
