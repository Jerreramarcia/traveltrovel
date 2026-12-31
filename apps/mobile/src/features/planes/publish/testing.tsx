import { planFixture, planId, stopId } from "../testing";
import type { Draft, MyPlan } from "./api";

// Datos de los tests de publicar. Se usan con `renderApp` y el servidor falso de `lib/testing`.

export const PLAN = planId(1);
export const TRIP_KYOTO = "b1000000-0000-4000-8000-00000000000a";
export const TRIP_LISBOA = "b1000000-0000-4000-8000-00000000000b";

export const tripSummary = (id: string, name: string, overrides: object = {}) => ({
  id,
  name,
  destination: { name, address: null, lat: 35, lng: 135.7, source: "search", ref: null },
  timeZone: "Asia/Tokyo",
  startDate: "2026-10-14",
  endDate: "2026-10-17",
  status: "past",
  archived: false,
  dayCount: 4,
  stopCount: 14,
  myRole: "organizer",
  currency: "EUR",
  ...overrides,
});

export const myPlan = (overrides: Partial<MyPlan> = {}): MyPlan => ({
  ...planFixture(1, {
    title: "Kioto en 3 días",
    city: "Kioto",
    author: { kind: "profile", name: "Ana", profileLink: null },
  }),
  status: "draft",
  draftStep: 3,
  rejection: null,
  publishedVersion: null,
  hasDraftVersion: false,
  sourceTripId: TRIP_KYOTO,
  hiddenAt: null,
  removal: null,
  ...overrides,
});

type DraftStop = Draft["itinerary"][number]["stops"][number];

export const draftStop = (
  n: number,
  name: string,
  overrides: Partial<DraftStop> = {},
): DraftStop => ({
  id: stopId(n),
  time: "08:30",
  durationMinutes: 60,
  name,
  kind: "",
  neighborhood: "",
  lat: 35,
  lng: 135.7,
  priceLevel: "€",
  isHiddenGem: false,
  whatToDo: "",
  tip: null,
  travelToNext: null,
  sources: [],
  ...overrides,
});

/** Borrador de 2 días: «Nishiki» (con consejo) y «Gion» el día 1; «Pontocho» el día 2. */
export function draftFixture(overrides: Partial<Draft> = {}): Draft {
  return {
    planId: PLAN,
    version: 1,
    city: "Kioto",
    step: 2,
    details: {
      title: "Kioto en 3 días",
      summary: "",
      categories: [],
      forWhom: "",
      pace: null,
      bestTime: "",
      budgetPerDayEur: null,
      tips: [],
    },
    itinerary: [
      {
        day: 1,
        title: "Día 1",
        excursion: null,
        stops: [
          draftStop(1, "Desayuno en Nishiki", { tip: "Ve temprano." }),
          draftStop(2, "Santuario Yasaka", { time: "10:30" }),
        ],
      },
      {
        day: 2,
        title: "Día 2",
        excursion: null,
        stops: [draftStop(3, "Cena en Pontocho", { time: "18:30" })],
      },
    ],
    selection: [],
    peopleConfirmed: false,
    ...overrides,
  };
}
