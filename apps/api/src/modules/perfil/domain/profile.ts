export const LANGUAGES = ["es", "en", "pt", "fr", "de", "it"] as const;
export type Language = (typeof LANGUAGES)[number];

import type { Currency, DomainEvent } from "@app/shared";

export { CURRENCIES, type Currency } from "@app/shared";

export type Preferences = {
  interests: string[];
  budgetPerTrip: number | null;
  intent: ("plan" | "publish")[];
  notifications: {
    tripExpenses: boolean;
    bookings: boolean;
    salesAndReviews: boolean;
    newsByEmail: boolean;
    weeklySummary: boolean;
  };
  privacy: {
    publicProfile: boolean;
    showPersonalTrips: boolean;
    findableByEmail: boolean;
    stripPhotoLocation: boolean;
  };
};

/** Preferencias de una cuenta recién creada (las mismas que da el contrato al omitir campos). */
export function defaultPreferences(): Preferences {
  return {
    interests: [],
    budgetPerTrip: null,
    intent: [],
    notifications: {
      tripExpenses: true,
      bookings: true,
      salesAndReviews: true,
      newsByEmail: false,
      weeklySummary: false,
    },
    privacy: {
      publicProfile: false,
      showPersonalTrips: false,
      findableByEmail: false,
      stripPhotoLocation: true,
    },
  };
}

export type Profile = {
  id: string;
  /** Id de la identidad en el proveedor de auth; nunca sale por la API. */
  authId: string;
  name: string;
  /** Siempre en minúsculas. */
  username: string;
  city: string | null;
  bio: string | null;
  language: Language;
  currency: Currency;
  preferences: Preferences;
  onboardingCompletedAt: Date | null;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export const DELETED_NAME = "Usuario eliminado";

/**
 * Lo que queda de un perfil borrado. El usuario lleva el id completo (uuid): es único por
 * construcción, así que el índice único nunca choca, y su `-` no cabe en un usuario real
 * (`a-z0-9._`), así que tampoco puede chocar con uno elegido por alguien. Pasa de 30
 * caracteres, pero esa regla se valida al escribir un usuario, no al guardar este.
 */
export function anonymizedFields(
  id: string,
): Pick<Profile, "name" | "username" | "city" | "bio" | "preferences"> {
  return {
    name: DELETED_NAME,
    username: `eliminado-${id}`,
    city: null,
    bio: null,
    preferences: defaultPreferences(),
  };
}

/**
 * Una persona apaga «Perfil público» (estaba encendido). `guardados` lo escucha y pasa a «Solo yo»
 * sus listas públicas (spec 6b §2.6.7).
 */
export type PublicProfileTurnedOff = DomainEvent & {
  type: "perfil.PublicProfileTurnedOff";
  profileId: string;
};
