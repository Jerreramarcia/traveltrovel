export const LANGUAGES = ["es", "en", "pt", "fr", "de", "it"] as const;
export type Language = (typeof LANGUAGES)[number];

export const CURRENCIES = ["EUR", "USD", "GBP", "JPY"] as const;
export type Currency = (typeof CURRENCIES)[number];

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
      publicProfile: true,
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
