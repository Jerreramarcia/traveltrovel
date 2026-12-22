import { addDays, nowInZone } from "@app/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { sessionStore } from "../../lib/session";
import { sessionFixture } from "../../lib/testing";
import { SessionProvider } from "../identidad";
import type { Place, Stop, Trip, TripSummary } from "./api";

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
    myRole: "organizer",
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

export function stopFixture(overrides: Partial<Stop> = {}): Stop {
  return {
    id: "0190a000-0000-7000-8000-0000000000a1",
    dayNumber: 1,
    position: 0,
    place: placeFixture({
      name: "Fushimi Inari",
      address: "Fushimi, Kioto",
      lat: 34.9671,
      lng: 135.7727,
    }),
    startTime: null,
    durationMinutes: null,
    estimatedCost: null,
    notes: null,
    travelFromPrevious: null,
    ...overrides,
  };
}

/** Un viaje con las paradas dadas repartidas por su `dayNumber` (sus `position` se reescriben). */
export function tripWithStops(stops: Stop[], overrides: Partial<TripSummary> = {}): Trip {
  const trip = tripFixture({ stopCount: stops.length, ...overrides });
  return {
    ...trip,
    days: trip.days.map((day) => ({
      ...day,
      stops: stops
        .filter((stop) => stop.dayNumber === day.dayNumber)
        .map((stop, position) => ({ ...stop, position })),
    })),
  };
}

/**
 * Pinta `ui` con la sesión guardada, `SessionProvider` y react-query (sin reintentos, salvo que
 * se pase el cliente de la app, `createQueryClient()`).
 */
export async function renderApp(
  ui: ReactElement,
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
) {
  await sessionStore.clear();
  await sessionStore.save(sessionFixture());
  const view = await render(
    <QueryClientProvider client={client}>
      <SessionProvider>{ui}</SessionProvider>
    </QueryClientProvider>,
  );
  return { ...view, client };
}

/**
 * Hace el «deslizar para recargar» de la pantalla pintada: dispara el `onRefresh` del
 * `refreshControl` del primer scroll que lo lleve. Falla si ninguno lo lleva.
 */
export async function pullToRefresh(): Promise<void> {
  const [scroll] = screen.container.queryAll((node) => node.props["refreshControl"] !== undefined);
  if (scroll === undefined) throw new Error("ningún scroll con refreshControl");
  const control = scroll.props["refreshControl"] as ReactElement<{ onRefresh: () => void }>;
  await act(async () => {
    control.props.onRefresh();
    await Promise.resolve();
  });
}
