import { uuidv7 } from "../../../platform/uuid.js";
import { defaultPreferences, type Profile } from "../domain/profile.js";
import { generateUsername } from "../domain/username.js";
import type { ProfileRepository } from "./profile-repository.js";

export type EnsureProfileDeps = {
  repo: ProfileRepository;
  now?: () => Date;
  newId?: () => string;
};

/** Intentos antes de rendirse: solo se repite si otro perfil nos quita el usuario en la carrera. */
const MAX_ATTEMPTS = 5;
const FALLBACK_NAME = "Viajero";
const MAX_NAME = 80;

/**
 * Devuelve el perfil de `authId`, creándolo si no existe. Idempotente y segura ante peticiones
 * concurrentes: la unicidad la garantiza el repositorio, y quien pierde la carrera lee el perfil
 * del ganador. Devuelve también un perfil borrado (`deletedAt`): nunca crea otro encima.
 */
export async function ensureProfile(
  deps: EnsureProfileDeps,
  authId: string,
  hint: { name: string },
): Promise<Profile> {
  const now = deps.now ?? (() => new Date());
  const newId = deps.newId ?? (() => uuidv7());
  const name = hint.name.trim().slice(0, MAX_NAME) || FALLBACK_NAME;

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const existing = await deps.repo.findByAuthId(authId);
    if (existing) return existing;
    const username = await generateUsername(
      name,
      async (candidate) => (await deps.repo.findByUsername(candidate)) !== null,
    );
    const created = await deps.repo.insertIfAbsent({
      id: newId(),
      authId,
      name,
      username,
      preferences: defaultPreferences(),
      createdAt: now(),
    });
    if (created) return created;
    // Conflicto: o llegó otro `ensureProfile` del mismo authId (la vuelta lo lee), o alguien
    // tomó ese usuario en medio (la vuelta genera otro).
  }
  throw new Error("ensureProfile: no se pudo crear el perfil");
}

/** Adaptador para identidad: el id del perfil de una persona, creándolo si falta. */
export function createProfileIdResolver(
  deps: EnsureProfileDeps,
): (authId: string, hint: { name: string }) => Promise<string> {
  return async (authId, hint) => (await ensureProfile(deps, authId, hint)).id;
}
