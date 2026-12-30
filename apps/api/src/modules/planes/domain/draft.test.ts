import { describe, expect, it } from "vitest";
import { type Draft, submitProblems } from "./draft.js";

const draft = (tips: string[]): Draft => ({
  planId: "plan",
  version: 1,
  step: 4,
  details: {
    title: "Kioto en 3 días",
    summary: "Tres días andando por Kioto, sin prisa.",
    categories: ["cultura"],
    forWhom: "",
    pace: null,
    bestTime: "",
    budgetPerDayEur: null,
    tips,
  },
  itinerary: [
    {
      day: 1,
      title: "Día 1",
      excursion: null,
      stops: [
        {
          id: "s1",
          sourceStopId: null,
          time: "09:00",
          durationMinutes: 60,
          name: "Nishiki",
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
        },
      ],
    },
  ],
  selection: [],
  peopleConfirmed: true,
  summaryTouched: false,
  categoriesTouched: false,
  city: "Kioto",
  country: "Japón",
  timeZone: "Asia/Tokyo",
  updatedAt: new Date(0),
});

describe("submitProblems", () => {
  it("los consejos generales son opcionales: con ninguno o con uno se puede enviar", () => {
    expect(submitProblems(draft([]), true)).toEqual([]);
    expect(submitProblems(draft(["Madruga."]), true)).toEqual([]);
  });
});
