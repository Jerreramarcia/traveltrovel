import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { sessionStore } from "../../lib/session";
import { sessionFixture } from "../../lib/testing";
import { SessionProvider } from "../identidad";
import type { Trip } from "../viajes";
import type { Invitation, InvitationList, Traveler, Travelers } from "./api";

// Utilidades de los tests de grupo. Requieren `jest.mock("../../lib/api")` y un almacén seguro
// en memoria (`secureStoreMock`).

export const TRIP_ID = "0190a000-0000-7000-8000-000000000001";
export const ME_ID = "0190a000-0000-7000-8000-0000000000e1";
export const ANA_ID = "0190a000-0000-7000-8000-0000000000e2";
export const LUIS_ID = "0190a000-0000-7000-8000-0000000000e3";
export const CARLOS_INVITATION_ID = "0190a000-0000-7000-8000-0000000000f1";
export const CLAIMED_ID = "0190a000-0000-7000-8000-0000000000e5";
export const LINK_ID = "0190a000-0000-7000-8000-0000000000f2";

export const LINK_URL = "http://localhost:8788/i/AbCdEfGhIjKlMnOpQrStUv";
export const CARLOS_URL = "http://localhost:8788/i/CarlosCarlosCarlos0001";
const EXPIRES = "2030-01-08T10:00:00.000Z";

export function tripFixture(overrides: Partial<Trip> = {}): Trip {
  return {
    id: TRIP_ID,
    name: "Kioto",
    destination: {
      name: "Kioto",
      address: "Kioto, Japón",
      lat: 35.0116,
      lng: 135.7681,
      source: "search",
      ref: "R-1",
    },
    timeZone: "UTC",
    startDate: "2030-10-14",
    endDate: "2030-10-17",
    status: "upcoming",
    archived: false,
    dayCount: 4,
    stopCount: 0,
    myRole: "organizer",
    currency: "EUR",
    plan: null,
    days: [1, 2, 3, 4].map((dayNumber) => ({
      dayNumber,
      date: `2030-10-${String(13 + dayNumber)}`,
      stops: [],
    })),
    ...overrides,
  };
}

export const me: Traveler = {
  participantId: ME_ID,
  name: "Juanma Herrera",
  role: "organizer",
  isMe: true,
  contact: null,
  claimedFromName: null,
};
export const ana: Traveler = {
  participantId: ANA_ID,
  name: "Ana",
  role: "traveler",
  isMe: false,
  contact: null,
  claimedFromName: null,
};
export const luis: Traveler = {
  participantId: LUIS_ID,
  name: "Luis",
  role: "guest",
  isMe: false,
  contact: null,
  claimedFromName: null,
};

/** Marta, con cuenta, que se unió ocupando la ficha sin cuenta de Luis. */
export const claimed: Traveler = {
  participantId: CLAIMED_ID,
  name: "Marta",
  role: "traveler",
  isMe: false,
  contact: null,
  claimedFromName: "Luis",
};

/** Organizador (tú), una viajera, una persona sin cuenta y la invitación pendiente de Carlos. */
export function travelersFixture(overrides: Partial<Travelers> = {}): Travelers {
  return {
    members: [me, ana, luis],
    pending: [
      {
        invitationId: CARLOS_INVITATION_ID,
        inviteeName: "Carlos",
        role: "traveler",
        expiresAt: EXPIRES,
      },
    ],
    ...overrides,
  };
}

export function invitationFixture(overrides: Partial<Invitation> = {}): Invitation {
  return {
    id: LINK_ID,
    kind: "link",
    role: "traveler",
    inviteeName: null,
    url: LINK_URL,
    expiresAt: EXPIRES,
    ...overrides,
  };
}

export function invitationsFixture(overrides: Partial<InvitationList> = {}): InvitationList {
  return {
    link: invitationFixture(),
    pending: [
      invitationFixture({
        id: CARLOS_INVITATION_ID,
        kind: "personal",
        inviteeName: "Carlos",
        url: CARLOS_URL,
      }),
    ],
    ...overrides,
  };
}

/** Pinta `ui` con la sesión guardada, `SessionProvider` y react-query (sin reintentos). */
export async function renderApp(ui: ReactElement) {
  await sessionStore.clear();
  await sessionStore.save(sessionFixture());
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = await render(
    <QueryClientProvider client={client}>
      <SessionProvider>{ui}</SessionProvider>
    </QueryClientProvider>,
  );
  return { ...view, client };
}
