import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { sessionStore } from "../../lib/session";
import { ToastProvider } from "../../lib/toast";
import { sessionFixture } from "../../lib/testing";
import { SessionProvider } from "../identidad";
import type { Stop, Trip } from "../viajes";
import type { Photo } from "./api";
import type { DiaryEntry } from "./memories";
import type { TripVideo } from "./stopMedia";

// Datos de los tests de Fotos: el viaje a Kioto del 14 al 17 de octubre de 2030, con Gion y el
// mercado Nishiki el día 1 y Fushimi Inari el día 2. Requieren `jest.mock("../../lib/api")` y,
// para pintar, un almacén seguro en memoria (`secureStoreMock`).

export const TRIP_ID = "0190a000-0000-7000-8000-000000000001";
export const STOP_GION = "0190a000-0000-7000-8000-0000000000c1";
export const STOP_NISHIKI = "0190a000-0000-7000-8000-0000000000c2";
export const STOP_FUSHIMI = "0190a000-0000-7000-8000-0000000000c3";
export const PHOTO_A = "0190a000-0000-7000-8000-0000000000f1";

function stop(
  id: string,
  dayNumber: number,
  position: number,
  name: string,
  lat: number,
  lng: number,
): Stop {
  return {
    id,
    dayNumber,
    position,
    place: { name, address: null, lat, lng, source: "search", ref: null },
    startTime: null,
    durationMinutes: null,
    estimatedCost: null,
    notes: null,
    travelFromPrevious: null,
    travelNote: null,
    sourcePlan: null,
  };
}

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
    stopCount: 3,
    myRole: "organizer",
    currency: "EUR",
    plan: null,
    days: [
      {
        dayNumber: 1,
        date: "2030-10-14",
        stops: [
          stop(STOP_GION, 1, 0, "Gion", 35.0037, 135.7756),
          stop(STOP_NISHIKI, 1, 1, "Mercado Nishiki", 35.005, 135.7649),
        ],
      },
      {
        dayNumber: 2,
        date: "2030-10-15",
        stops: [stop(STOP_FUSHIMI, 2, 0, "Fushimi Inari", 34.9671, 135.7727)],
      },
      { dayNumber: 3, date: "2030-10-16", stops: [] },
      { dayNumber: 4, date: "2030-10-17", stops: [] },
    ],
    ...overrides,
  };
}

export const photoId = (n: number) => `0190a000-0000-7000-8000-${String(n).padStart(12, "0")}`;

export function photoFixture(overrides: Partial<Photo> = {}): Photo {
  return {
    id: PHOTO_A,
    tripId: TRIP_ID,
    dayNumber: 1,
    stopId: STOP_GION,
    takenAt: "2030-10-14T10:00",
    width: 2048,
    height: 1536,
    uploadedBy: { name: "Marta" },
    mine: false,
    private: false,
    createdAt: "2030-10-20T10:00:00.000Z",
    ...overrides,
  };
}

/**
 * 14 fotos en el orden de la API: el día 1 tiene 5 (3 en Gion, 1 en Nishiki y 1 sin parada), el
 * día 2 tiene 6 en Fushimi Inari y 3 están sin ubicación. La 1 es tuya.
 */
export function albumFixture(): Photo[] {
  const at = (n: number, fields: Partial<Photo>) => photoFixture({ id: photoId(n), ...fields });
  return [
    at(1, { stopId: STOP_NISHIKI, mine: true, uploadedBy: { name: "Juanma" } }),
    at(2, {}),
    at(3, {}),
    at(4, { stopId: null }),
    at(5, {}),
    ...[6, 7, 8, 9, 10, 11].map((n) =>
      at(n, { dayNumber: 2, stopId: STOP_FUSHIMI, takenAt: "2030-10-15T09:00" }),
    ),
    at(12, { dayNumber: null, stopId: null, takenAt: null }),
    at(13, { dayNumber: null, stopId: null, takenAt: "2030-10-20T12:00" }),
    at(14, { dayNumber: null, stopId: null, takenAt: null, uploadedBy: null }),
  ];
}

export function videoFixture(overrides: Partial<TripVideo> = {}): TripVideo {
  return {
    id: photoId(900),
    tripId: TRIP_ID,
    memoryId: null,
    ready: true,
    dayNumber: 2,
    stopId: STOP_FUSHIMI,
    takenAt: "2030-10-15T11:40",
    durationSeconds: 24,
    width: 1280,
    height: 720,
    uploadedBy: { name: "Ana" },
    mine: false,
    private: false,
    createdAt: "2030-10-20T10:00:00.000Z",
    ...overrides,
  };
}

/** Una entrada del diario con su recuerdo. */
export function entryFixture({
  id,
  author = "Ana",
  mine = false,
  note = null,
  dayNumber = 1,
  stopId = STOP_GION,
  visibility = "group",
  media = [],
}: {
  id: string;
  author?: string;
  mine?: boolean;
  note?: string | null;
  dayNumber?: number;
  stopId?: string | null;
  visibility?: "group" | "private";
  media?: DiaryEntry["media"];
}): DiaryEntry {
  const at = "2030-10-20T10:00:00.000Z";
  return {
    memory: {
      id,
      tripId: TRIP_ID,
      note,
      dayNumber,
      stopId,
      visibility,
      author: { name: author },
      mine,
      createdAt: at,
    },
    author: { name: author },
    media,
    dayNumber,
    stopId,
    at,
  };
}

/** Pinta `ui` con la sesión guardada, `SessionProvider` y react-query (sin reintentos). */
export async function renderApp(ui: ReactElement, seed?: (client: QueryClient) => void) {
  await sessionStore.clear();
  await sessionStore.save(sessionFixture());
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  seed?.(client);
  const view = await render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <SessionProvider>{ui}</SessionProvider>
      </ToastProvider>
    </QueryClientProvider>,
  );
  return { ...view, client };
}
