import { err, ok, type Result } from "@app/shared";
import type { Preferences, Profile } from "../domain/profile.js";
import type { ProfileChanges, ProfileRepository } from "./profile-repository.js";

/** Preferencias parciales de un PATCH: lo que falta no se toca, ni dentro de `privacy`. */
export type PreferencesPatch = Partial<
  Omit<Preferences, "notifications" | "privacy"> & {
    notifications: Partial<Preferences["notifications"]>;
    privacy: Partial<Preferences["privacy"]>;
  }
>;

/** Cambios que pide la persona; `onboardingCompleted` solo puede ser `true`. */
export type ProfilePatch = Omit<ProfileChanges, "onboardingCompletedAt" | "preferences"> & {
  onboardingCompleted?: true;
  preferences?: PreferencesPatch;
};

/** Mezcla en profundidad sobre lo guardado; las listas se sustituyen, no se concatenan. */
function mergePreferences(stored: Preferences, patch: PreferencesPatch): Preferences {
  return {
    interests: patch.interests ?? stored.interests,
    budgetPerTrip: patch.budgetPerTrip === undefined ? stored.budgetPerTrip : patch.budgetPerTrip,
    intent: patch.intent ?? stored.intent,
    notifications: { ...stored.notifications, ...definedOnly(patch.notifications) },
    privacy: { ...stored.privacy, ...definedOnly(patch.privacy) },
  };
}

function definedOnly<T extends object>(value: T | undefined): Partial<T> {
  return Object.fromEntries(
    Object.entries(value ?? {}).filter(([, v]) => v !== undefined),
  ) as Partial<T>;
}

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
  const { onboardingCompleted, preferences, ...rest } = patch;
  const changes: ProfileChanges = { ...rest };
  if (preferences) changes.preferences = mergePreferences(profile.preferences, preferences);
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
