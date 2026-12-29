import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { sessionStore } from "../../lib/session";
import { sessionFixture } from "../../lib/testing";
import { SessionProvider } from "../identidad";
import type { Trip } from "../viajes";
import type { Booking } from "./api";

// Datos de los tests de la Cartera: el viaje a Kioto del 14 al 17 de octubre de 2030 y sus
// reservas. Requieren `jest.mock("../../lib/api")` y un almacén seguro en memoria
// (`secureStoreMock`).

export const TRIP_ID = "0190a000-0000-7000-8000-000000000001";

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
    timeZone: "Asia/Tokyo",
    startDate: "2030-10-14",
    endDate: "2030-10-17",
    status: "upcoming",
    archived: false,
    dayCount: 4,
    stopCount: 0,
    myRole: "organizer",
    currency: "EUR",
    plan: null,
    days: [],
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

export const FLIGHT_ID = "0190a000-0000-7000-8000-0000000000b1";
export const HOTEL_ID = "0190a000-0000-7000-8000-0000000000b2";
export const TEA_ID = "0190a000-0000-7000-8000-0000000000b3";
export const IMAGE_FILE_ID = "0190a000-0000-7000-8000-0000000000f1";

export function bookingFixture(overrides: Partial<Booking> = {}): Booking {
  return {
    id: FLIGHT_ID,
    tripId: TRIP_ID,
    kind: "flight",
    title: "Vuelo Madrid → Osaka",
    startDate: "2030-10-14",
    startTime: "07:40",
    endDate: null,
    endTime: null,
    locator: "X9K2LM",
    notes: "Terminal 4",
    price: { amountMinor: 61200, currency: "EUR" },
    code: null,
    visibility: "group",
    files: [],
    createdBy: { name: "Juanma" },
    mine: true,
    updatedAt: "2030-10-01T10:00:00.000Z",
    ...overrides,
  };
}

/** Vuelo y hotel el lunes 14 (el hotel, hasta el 17) y la ceremonia del té con QR el martes 15. */
export function bookingsFixture(): Booking[] {
  return [
    bookingFixture(),
    bookingFixture({
      id: HOTEL_ID,
      kind: "lodging",
      title: "Hotel Gion",
      startTime: "13:30",
      endDate: "2030-10-17",
      endTime: "11:00",
      locator: "HK4F2Q",
      notes: null,
      price: null,
    }),
    bookingFixture({
      id: TEA_ID,
      kind: "activity",
      title: "Ceremonia del té",
      startDate: "2030-10-15",
      startTime: "15:30",
      locator: null,
      notes: "2 plazas",
      price: null,
      code: { text: "TEA-2030-15", format: "qr" },
      createdBy: { name: "Ana" },
      mine: false,
    }),
  ];
}
