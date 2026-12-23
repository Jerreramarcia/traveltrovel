import type { Result } from "@app/shared";
import type { Currency, Language, Preferences, Profile } from "../domain/profile.js";

/** Datos de un perfil nuevo; el id (uuid v7) y las fechas los pone quien lo crea. */
export type NewProfile = Pick<
  Profile,
  "id" | "authId" | "name" | "username" | "preferences" | "createdAt"
>;

export type ProfileChanges = {
  username?: string;
  name?: string;
  bio?: string | null;
  city?: string | null;
  language?: Language;
  currency?: Currency;
  preferences?: Preferences;
  onboardingCompletedAt?: Date;
};

export type UpdateFailure = "username_taken" | "not_found";

export interface ProfileRepository {
  /** Incluye los perfiles con `deletedAt`. */
  findById(id: string): Promise<Profile | null>;
  /** Incluye los perfiles con `deletedAt`: quien llama decide qué hacer con ellos. */
  findByAuthId(authId: string): Promise<Profile | null>;
  /** Sin distinguir mayúsculas. Incluye los perfiles con `deletedAt`. */
  findByUsername(username: string): Promise<Profile | null>;
  /**
   * Crea el perfil salvo que ya exista uno con ese `authId` o ese usuario (sin distinguir
   * mayúsculas); en ese caso devuelve `null` sin cambiar nada. Es atómico entre peticiones
   * concurrentes.
   */
  insertIfAbsent(profile: NewProfile): Promise<Profile | null>;
  update(id: string, changes: ProfileChanges, now: Date): Promise<Result<Profile, UpdateFailure>>;
  /**
   * Deja el perfil anonimizado (`anonymizedFields`) y con `deletedAt` = `now`, todo en una sola
   * operación atómica. Conserva `id`, `authId` y `createdAt`. `not_found` si no existe o ya
   * estaba borrado: borrar dos veces no pisa la fecha del primer borrado.
   */
  anonymize(id: string, now: Date): Promise<Result<Profile, "not_found">>;
}
