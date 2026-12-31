import { err, ok, type Result } from "@app/shared";
import type { EventBus } from "../../../platform/events.js";
import type { Preferences, Profile, PublicProfileTurnedOff } from "../domain/profile.js";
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

export type UpdateProfileFailure = "username_taken" | "not_found";

export async function updateProfile(
  deps: { repo: ProfileRepository; events: EventBus; now?: () => Date },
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
  if (!result.ok) return err(result.error);
  // Al apagar «Perfil público», sus listas públicas pasan a «Solo yo» (lo hace `guardados`).
  if (
    profile.preferences.privacy.publicProfile &&
    !result.value.preferences.privacy.publicProfile
  ) {
    const event: PublicProfileTurnedOff = {
      type: "perfil.PublicProfileTurnedOff",
      occurredAt: now,
      profileId: profile.id,
    };
    await deps.events.publish(event);
  }
  return ok(result.value);
}
