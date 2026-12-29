import { InMemoryPlanRepository } from "../infrastructure/in-memory-plan-repository.js";
import { InMemorySearchIndex } from "../infrastructure/in-memory-search-index.js";
import type { DraftDeps } from "../application/draft-use-cases.js";
import { FakeAuthorNames, FakeMedia, FakeTripBudget, FakeTripSource } from "./fakes.js";

export const ANA = "00000000-0000-7000-8d05-00000000a001";
export const BEA = "00000000-0000-7000-8d05-00000000a002";
export const TOM = "00000000-0000-7000-8d05-00000000a003";
export const TRIP = "00000000-0000-7000-8d05-0000000000f1";
export const TRIP_STOPS = [
  "00000000-0000-7000-8d05-0000000005a1",
  "00000000-0000-7000-8d05-0000000005a2",
  "00000000-0000-7000-8d05-0000000005a3",
] as const;

const NOW = new Date("2026-12-24T10:00:00.000Z");

/** Un viaje a Lisboa de 4 días con tres paradas (días 1, 1 y 3); Ana lo organiza y Tom viaja. */
export function setupDraft() {
  const plans = new InMemoryPlanRepository();
  const search = new InMemorySearchIndex();
  const trips = new FakeTripSource();
  const budget = new FakeTripBudget();
  const media = new FakeMedia();
  const stop = (n: number, dayNumber: number, position: number, cost: number | null) => ({
    id: TRIP_STOPS[n] as string,
    dayNumber,
    position,
    name: `Parada ${String(n + 1)}`,
    lat: 38.7 + n / 100,
    lng: -9.1,
    startTime: n === 2 ? null : `${String(9 + n)}:00`.padStart(5, "0"),
    durationMinutes: n === 0 ? 90 : n === 1 ? 5 : null,
    travelToNext: n === 0 ? { mode: "a pie", minutes: 12 } : null,
    estimatedCost: cost,
  });
  trips.add(
    TRIP,
    {
      trip: {
        name: "Lisboa con amigos",
        destinationName: "Lisboa",
        timeZone: "Europe/Lisbon",
        startDate: "2027-03-10",
        days: 4,
      },
      stops: [stop(0, 1, 0, 0), stop(1, 1, 1, 10), stop(2, 3, 0, null)],
    },
    { [ANA]: "organizer", [TOM]: "traveler" },
  );
  let ids = 0;
  const clock = { now: NOW.getTime() };
  const reports: unknown[] = [];
  const deps: DraftDeps = {
    plans,
    search,
    trips,
    budget,
    tripMedia: media,
    media,
    errorReporter: { capture: (error) => void reports.push(error) },
    authors: new FakeAuthorNames({ [ANA]: "Ana Pérez" }),
    newId: () => `00000000-0000-7000-8d05-e${String(++ids).padStart(11, "0")}`,
    now: () => new Date(clock.now),
  };
  return { deps, plans, search, trips, budget, media, clock, reports };
}
