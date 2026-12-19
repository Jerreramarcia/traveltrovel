import { err, ok, type Result } from "@app/shared";
import type { Profile } from "../domain/profile.js";
import type { ProfileChanges, ProfileRepository } from "./profile-repository.js";

/** Cambios que pide la persona; `onboardingCompleted` solo puede ser `true`. */
export type ProfilePatch = Omit<ProfileChanges, "onboardingCompletedAt"> & {
  onboardingCompleted?: true;
};

/** Datos que ve cualquiera de un perfil público. */
export type PublicProfile = {
  username: string;
  name: string;
  bio: string | null;
  city: string | null;
  counters: { plans: number; travelers: number; trips: number };
};

export type UpdateProfileFailure = "username_taken" | "not_found";

export async function updateProfile(
  deps: { repo: ProfileRepository; now?: () => Date },
  profile: Profile,
  patch: ProfilePatch,
): Promise<Result<Profile, UpdateProfileFailure>> {
  const now = (deps.now ?? (() => new Date()))();
  const { onboardingCompleted, ...rest } = patch;
  const changes: ProfileChanges = { ...rest };
  // Completar los primeros pasos es irreversible y conserva la primera fecha.
  if (onboardingCompleted && !profile.onboardingCompletedAt) changes.onboardingCompletedAt = now;
  const result = await deps.repo.update(profile.id, changes, now);
  return result.ok ? ok(result.value) : err(result.error);
}

/** `null` si no existe, está borrado o su dueño lo tiene privado: no se distinguen. */
export async function getPublicProfile(
  deps: { repo: ProfileRepository },
  username: string,
): Promise<PublicProfile | null> {
  const profile = await deps.repo.findByUsername(username);
  if (!profile || profile.deletedAt || !profile.preferences.privacy.publicProfile) return null;
  return {
    username: profile.username,
    name: profile.name,
    bio: profile.bio,
    city: profile.city,
    // Todavía no hay planes, viajeros ni viajes: salen a 0 hasta que existan sus módulos.
    counters: { plans: 0, travelers: 0, trips: 0 },
  };
}
