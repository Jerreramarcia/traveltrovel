import type { CreatorPage, PlanRating, PlanSummary, PublicListSummary } from "@app/contracts";
import type { ProfileRepository } from "./profile-repository.js";

/** Lo que cuenta `planes` de los planes publicados y visibles de una persona. */
export type CreatorStatsResult = {
  plans: PlanSummary[];
  counters: { plans: number; travelers: number };
  places: { countries: number; cities: number };
  verifiedTrips: number | null;
};

/** Puerto de `planes` (se implementa en `app.ts`; `perfil` no importa `planes`). */
export interface CreatorStats {
  of(profileId: string): Promise<CreatorStatsResult>;
}

/** Puerto de `planes`: la media y el número de las reseñas visibles de todos sus planes visibles. */
export interface CreatorRating {
  of(profileId: string): Promise<PlanRating>;
}

/** Puerto de `guardados`: las listas públicas de una persona. */
export interface PublicLists {
  of(profileId: string): Promise<PublicListSummary[]>;
}

/** Puerto de `comunidad`: los creadores que ha ocultado quien mira. */
export interface ViewerHiddenCreators {
  of(viewerId: string): Promise<string[]>;
}

export type CreatorPageDeps = {
  repo: Pick<ProfileRepository, "findById" | "findByUsername">;
  stats: CreatorStats;
  rating: CreatorRating;
  lists: PublicLists;
  hidden: ViewerHiddenCreators;
};

/** Por `@usuario` (solo con «Perfil público») o por id (también con planes publicados). */
export type CreatorKey = { username: string } | { profileId: string };

/** La inicial del nombre (la primera letra, en mayúscula), para el círculo de la página. */
const initialOf = (name: string): string =>
  Array.from(name.trim())[0]?.toLocaleUpperCase("es") ?? "";

/**
 * La página de un creador (spec 6b §2.3.1), o `null` si no tiene: no existe, borró la cuenta, se
 * pide por `@usuario` sin «Perfil público», o no tiene planes publicados y visibles ni «Perfil
 * público». Sin él, nada de `@usuario`, ciudad, bio ni listas: solo nombre, inicial, planes y
 * números. `viewer` es quien mira (`null` sin sesión), solo para `hiddenByMe`.
 */
export async function getCreatorPage(
  deps: CreatorPageDeps,
  key: CreatorKey,
  viewer: string | null,
): Promise<CreatorPage | null> {
  const profile =
    "username" in key
      ? await deps.repo.findByUsername(key.username)
      : await deps.repo.findById(key.profileId);
  if (!profile || profile.deletedAt) return null;
  const isPublic = profile.preferences.privacy.publicProfile;
  if ("username" in key && !isPublic) return null;
  const stats = await deps.stats.of(profile.id);
  if (!isPublic && stats.counters.plans === 0) return null;
  const [rating, lists, hidden] = await Promise.all([
    deps.rating.of(profile.id),
    isPublic ? deps.lists.of(profile.id) : Promise.resolve([]),
    viewer === null || viewer === profile.id ? Promise.resolve([]) : deps.hidden.of(viewer),
  ]);
  return {
    profileId: profile.id,
    name: profile.name,
    initial: initialOf(profile.name),
    username: isPublic ? profile.username : null,
    city: isPublic ? profile.city : null,
    bio: isPublic ? profile.bio : null,
    counters: stats.counters,
    rating,
    verifiedTrips: stats.verifiedTrips,
    places: stats.places,
    plans: stats.plans,
    lists,
    hiddenByMe: hidden.includes(profile.id),
  };
}
