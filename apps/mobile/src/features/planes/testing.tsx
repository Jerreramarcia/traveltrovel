import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { sessionStore } from "../../lib/session";
import { sessionFixture } from "../../lib/testing";
import { ToastProvider } from "../../lib/toast";
import { SessionProvider } from "../identidad";
import type { PlanSummary } from "./api";

// Datos de los tests de Descubrir y Buscar. Requieren `jest.mock("../../lib/api")` y un almacén
// seguro en memoria (`secureStoreMock`).

export const planId = (n: number) => `f6a00000-0000-4000-8000-${String(n).padStart(12, "0")}`;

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

/** Lisboa (3 días, cultura y gastronomía), Kioto (4, cultura y escapadas) y Marrakech (3, a pie). */
export function plansFixture(): PlanSummary[] {
  return [
    planFixture(1, {
      title: "Lisboa en 3 días",
      days: 3,
      categories: ["cultura", "gastronomia"],
      uses: 126,
      author: { kind: "profile", name: "Marta R.", profileLink: null },
    }),
    planFixture(2, {
      title: "Kioto en 4 días",
      city: "Kioto",
      country: "JP",
      days: 4,
      categories: ["cultura", "escapadas"],
    }),
    planFixture(3, {
      title: "Marrakech en 3 días",
      city: "Marrakech",
      country: "MA",
      categories: ["a-pie"],
    }),
  ];
}

/** Pinta `ui` sin sesión (o con ella, `signedIn`), con react-query sin reintentos. */
export async function renderApp(ui: ReactElement, { signedIn = false } = {}) {
  await sessionStore.clear();
  if (signedIn) await sessionStore.save(sessionFixture());
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = await render(
    <QueryClientProvider client={client}>
      <SessionProvider>
        <ToastProvider>{ui}</ToastProvider>
      </SessionProvider>
    </QueryClientProvider>,
  );
  return { ...view, client };
}

export const stopId = (n: number) => `f6b00000-0001-4000-8000-${String(100 + n).padStart(12, "0")}`;
export const mediaId = (n: number) => `f6c00000-0001-4000-8000-${String(n).padStart(12, "0")}`;

type Detail = import("./api").PlanDetail;

/**
 * «Lisboa a pie, 1 día» de Rui P. (12 viajeros): cuatro paradas (la segunda es un rincón gratis),
 * una excursión, 6 fotos (la 1, 2 y 3 en la primera parada; la 4 en la segunda; la 5 y el vídeo
 * 6 en la tercera) y consejos. Sin fotos: `media: []`.
 */
export function planDetailFixture(overrides: Partial<Detail> = {}): Detail {
  const stop = (
    n: number,
    time: string,
    name: string,
    priceLevel: "gratis" | "€" | "€€" | "€€€",
    extra: Partial<Detail["itinerary"][number]["stops"][number]> = {},
  ): Detail["itinerary"][number]["stops"][number] => ({
    id: stopId(n),
    originStopId: stopId(n),
    time,
    durationMinutes: 90,
    name,
    kind: "café",
    neighborhood: "Baixa",
    lat: 38.71,
    lng: -9.14,
    priceLevel,
    isHiddenGem: false,
    whatToDo: `Qué hacer en ${name}.`,
    tip: null,
    travelToNext: null,
    ...extra,
  });
  const media = (
    n: number,
    stop: number | null,
    position: number,
    kind: "photo" | "video" = "photo",
  ): Detail["media"][number] => ({
    id: mediaId(n),
    kind,
    stopId: stop === null ? null : stopId(stop),
    width: 1600,
    height: 1200,
    durationSeconds: kind === "video" ? 24 : null,
    position,
  });
  return {
    ...planFixture(1, {
      title: "Lisboa a pie, 1 día",
      author: { kind: "profile", name: "Rui P.", profileLink: null },
      uses: 12,
      days: 1,
      stops: 4,
      categories: ["a-pie"],
      cover: media(1, 1, 0),
    }),
    version: 1,
    summary: "Un día andando por Lisboa: de Baixa a Belém sin prisa.",
    forWhom: "Quien llega por primera vez y quiere verlo todo andando.",
    pace: "medio",
    bestTime: "De abril a junio.",
    budgetPerDayEur: 60,
    tips: ["Lleva calzado cómodo.", "Los miradouros se llenan al atardecer."],
    checkedOn: "2026-10-14",
    timeZone: "Europe/Lisbon",
    itinerary: [
      {
        day: 1,
        title: "Alfama y Belém",
        excursion: {
          destination: "Sintra",
          mode: "tren",
          minutesOneWay: 40,
          why: "Palacios entre la niebla, a 40 minutos de Lisboa.",
        },
        stops: [
          stop(1, "09:00", "Café en Baixa", "€€", {
            tip: "Pide el pastel de nata recién hecho.",
            travelToNext: { mode: "a pie", minutes: 14, note: null },
          }),
          stop(2, "10:30", "Miradouro da Graça", "gratis", {
            isHiddenGem: true,
            kind: "mirador",
            neighborhood: "Graça",
            travelToNext: { mode: "tranvia", minutes: 20, note: null },
          }),
          stop(3, "13:00", "Comida en Alfama", "€€", { neighborhood: "Alfama" }),
          stop(4, "16:30", "Tranvía 28 y Belém", "€€", { neighborhood: "Belém" }),
        ],
      },
    ],
    media: [
      media(1, 1, 0),
      media(2, 1, 1),
      media(3, 1, 2),
      media(4, 2, 0),
      media(5, 3, 0),
      media(6, 3, 1, "video"),
    ],
    hiddenByAuthor: false,
    saved: false,
    ...overrides,
  };
}
