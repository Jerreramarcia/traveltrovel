import { addDays, nowInZone } from "@app/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { sessionStore } from "../../lib/session";
import { sessionFixture } from "../../lib/testing";
import { SessionProvider } from "../identidad";
import type { Place, Trip, TripSummary } from "./api";

// Utilidades de los tests de viajes. Requieren `jest.mock("../../lib/api")` y un almacén seguro
// en memoria (`secureStoreMock`). Las fechas son relativas a hoy en `UTC` (la zona de los viajes
// de prueba) para que los tests no caduquen.

export const TRIP_ID = "0190a000-0000-7000-8000-000000000001";

/** Hoy en la zona de los viajes de prueba (`UTC`) desplazado `offset` días. */
export const dayFromToday = (offset: number): string =>
  addDays(nowInZone("UTC", new Date()).date, offset);

export function placeFixture(overrides: Partial<Place> = {}): Place {
  return {
    name: "Kioto",
    address: "Kioto, Japón",
    lat: 35.0116,
    lng: 135.7681,
    source: "search",
    ref: "R-1",
    ...overrides,
  };
}

export function summaryFixture(overrides: Partial<TripSummary> = {}): TripSummary {
  const startDate = overrides.startDate ?? dayFromToday(-1);
  const endDate = overrides.endDate ?? dayFromToday(2);
  return {
    id: TRIP_ID,
    name: "Kioto",
    destination: placeFixture(),
    timeZone: "UTC",
    startDate,
    endDate,
    status: "ongoing",
    archived: false,
    dayCount: 4,
    stopCount: 0,
    ...overrides,
  };
}

export function tripFixture(overrides: Partial<TripSummary> = {}): Trip {
  const summary = summaryFixture(overrides);
  return {
    ...summary,
    days: Array.from({ length: summary.dayCount }, (_, index) => ({
      dayNumber: index + 1,
      date: addDays(summary.startDate, index),
      stops: [],
    })),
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
