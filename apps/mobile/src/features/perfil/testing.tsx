import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { sessionStore, termsMarker } from "../../lib/session";
import { sessionFixture } from "../../lib/testing";
import { SessionProvider } from "../identidad";
import type { Profile } from "./api";

// Utilidades de los tests de perfil. Requieren `jest.mock("../../lib/api")` y un almacén seguro
// en memoria (`secureStoreMock`).

export function profileFixture(overrides: Partial<Profile> = {}): Profile {
  return {
    id: "5b0f2a0e-0000-4000-8000-000000000001",
    username: "juanma",
    name: "Juanma",
    email: "juanma@correo.com",
    bio: "Me gusta viajar con un plan.",
    city: "Madrid",
    language: "es",
    currency: "EUR",
    onboardingCompleted: true,
    preferences: {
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
    },
    createdAt: "2026-12-19T10:00:00.000Z",
    ...overrides,
  };
}

/** Pinta `ui` con la sesión guardada, `SessionProvider` y react-query (sin reintentos). */
export async function renderApp(
  ui: ReactElement,
  options: { signedIn?: boolean; termsPending?: boolean } = {},
) {
  await sessionStore.clear();
  if (options.signedIn !== false) await sessionStore.save(sessionFixture());
  if (options.termsPending === true) await termsMarker.set();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = await render(
    <QueryClientProvider client={client}>
      <SessionProvider>{ui}</SessionProvider>
    </QueryClientProvider>,
  );
  return { ...view, client };
}
