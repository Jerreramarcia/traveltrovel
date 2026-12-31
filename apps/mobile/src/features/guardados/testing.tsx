import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { sessionStore } from "../../lib/session";
import { sessionFixture } from "../../lib/testing";
import { SessionProvider } from "../identidad";
import type { PlanDetail, PlanSummary } from "../planes";
import type { SavedList, SavedListSummary, SavedPlace } from "./api";

// Datos de los tests de Guardados. Requieren `jest.mock("../../lib/api")` y un almacén seguro en
// memoria (`secureStoreMock`).

export const planId = (n: number) => `f6a00000-0000-4000-8000-${String(n).padStart(12, "0")}`;
export const stopId = (n: number) => `f6b00000-0001-4000-8000-${String(100 + n).padStart(12, "0")}`;
export const placeId = (n: number) => `f6d00000-0001-4000-8000-${String(n).padStart(12, "0")}`;
export const listId = (n: number) => `f6e00000-0001-4000-8000-${String(n).padStart(12, "0")}`;
export const itemId = (n: number) => `f6f00000-0001-4000-8000-${String(n).padStart(12, "0")}`;
export const TRIP_ID = "0190a000-0000-7000-8000-000000000001";

/** Pinta `ui` sin sesión (o con ella, `signedIn`), con react-query sin reintentos. */
export async function renderApp(ui: ReactElement, { signedIn = false } = {}) {
  await sessionStore.clear();
  if (signedIn) await sessionStore.save(sessionFixture());
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = await render(
    <QueryClientProvider client={client}>
      <SessionProvider>{ui}</SessionProvider>
    </QueryClientProvider>,
  );
  return { ...view, client };
}

export function planFixture(n: number, overrides: Partial<PlanSummary> = {}): PlanSummary {
  return {
    id: planId(n),
    title: `Plan ${String(n)}`,
    city: "Lisboa",
    country: "PT",
    days: 3,
    stops: 12,
    categories: ["cultura"],
    author: { kind: "app", name: "TravelTrovel", profileLink: null },
    uses: 0,
    cover: null,
    featured: true,
    verified: false,
    rating: { average: null, count: 0 },
    ...overrides,
  };
}

/** «Lisboa a pie, 1 día»: dos paradas y sin fotos. */
export function planDetailFixture(overrides: Partial<PlanDetail> = {}): PlanDetail {
  const stop = (n: number, name: string): PlanDetail["itinerary"][number]["stops"][number] => ({
    id: stopId(n),
    originStopId: stopId(n),
    time: "09:00",
    durationMinutes: 90,
    name,
    kind: "café",
    neighborhood: "Baixa",
    lat: 38.71,
    lng: -9.14,
    priceLevel: "€€",
    isHiddenGem: false,
    whatToDo: `Qué hacer en ${name}.`,
    tip: null,
    travelToNext: null,
  });
  return {
    ...planFixture(1, { title: "Lisboa a pie, 1 día", days: 1, stops: 2 }),
    version: 1,
    summary: "Un día andando por Lisboa.",
    forWhom: "",
    pace: "medio",
    bestTime: "",
    budgetPerDayEur: null,
    tips: [],
    checkedOn: "2026-10-14",
    timeZone: "Europe/Lisbon",
    itinerary: [
      {
        day: 1,
        title: "Alfama y Belém",
        excursion: null,
        stops: [stop(1, "Café en Baixa"), stop(2, "Miradouro da Graça")],
      },
    ],
    media: [],
    hiddenByAuthor: false,
    saved: false,
    ...overrides,
  };
}

/** Un viaje como lo lista la API (lo mínimo que pide la lista de viajes). */
export function tripSummaryFixture(id: string, name: string, archived = false) {
  return {
    id,
    name,
    destination: {
      name,
      address: name,
      lat: 35.01,
      lng: 135.76,
      source: "search" as const,
      ref: "R-1",
    },
    timeZone: "UTC",
    startDate: "2030-10-13",
    endDate: "2030-10-17",
    status: "upcoming" as const,
    archived,
    dayCount: 5,
    stopCount: 0,
    myRole: "organizer" as const,
    currency: "EUR",
  };
}

export function placeFixture(n: number, overrides: Partial<SavedPlace> = {}): SavedPlace {
  return {
    id: placeId(n),
    name: `Lugar ${String(n)}`,
    kind: "mercado",
    neighborhood: "Gion",
    lat: 35.005,
    lng: 135.764,
    planId: planId(2),
    planTitle: "Kioto en 4 días",
    ...overrides,
  };
}

export function listSummaryFixture(
  n: number,
  overrides: Partial<SavedListSummary> = {},
): SavedListSummary {
  return {
    id: listId(n),
    name: `Lista ${String(n)}`,
    visibility: "private",
    tripId: null,
    mine: true,
    itemCount: 0,
    ...overrides,
  };
}

export function listFixture(
  n: number,
  items: { plan?: PlanSummary; place?: SavedPlace }[] = [],
  { moderated = false, ...overrides }: Partial<Omit<SavedList, "items">> = {},
): SavedList {
  return {
    ...listSummaryFixture(n, { itemCount: items.length, ...overrides }),
    moderated,
    items: items.map((item, index) => ({
      id: itemId(index + 1),
      plan: item.plan ?? null,
      place: item.place ?? null,
    })),
  };
}
