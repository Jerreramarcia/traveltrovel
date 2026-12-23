import { InMemoryFileStorage } from "../../../platform/in-memory-file-storage.js";
import type { CarteraDeps } from "../application/booking-use-cases.js";
import type { BookingInput } from "../application/booking-use-cases.js";
import { InMemoryBookingRepository } from "../infrastructure/in-memory-booking-repository.js";
import { FakeTripMembers } from "./fake-trip-members.js";

export const TRIP_ID = "30000000-0000-4000-8000-000000000001";
export const OTHER_TRIP_ID = "30000000-0000-4000-8000-000000000002";
export const NOW = new Date("2026-12-20T12:00:00.000Z");

/** Bytes mínimos con la cabecera real de cada tipo. */
export const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]).buffer;
export const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).buffer;

/**
 * Un viaje con una persona de cada rol (Ana organiza, Tom viaja, Sol solo gastos, Vera solo ve)
 * y todo en memoria. `clock.now` gobierna el reloj de los casos de uso.
 */
export function setupCartera() {
  const members = new FakeTripMembers();
  const ana = members.add(TRIP_ID, "Ana", "organizer");
  const tom = members.add(TRIP_ID, "Tom", "traveler");
  const sol = members.add(TRIP_ID, "Sol", "spender");
  const vera = members.add(TRIP_ID, "Vera", "viewer");
  const zed = members.add(OTHER_TRIP_ID, "Zed", "organizer");
  const repo = new InMemoryBookingRepository();
  const storage = new InMemoryFileStorage();
  const clock = { now: NOW.getTime() };
  let ids = 0;
  const deps: CarteraDeps = {
    repo,
    members,
    storage,
    newId: () => `40000000-0000-4000-8000-${String(++ids).padStart(12, "0")}`,
    now: () => new Date(clock.now),
  };
  return { deps, members, repo, storage, clock, ana, tom, sol, vera, zed };
}

export function bookingInput(overrides: Partial<BookingInput> = {}): BookingInput {
  return {
    kind: "flight",
    title: "Vuelo Madrid → Osaka",
    startDate: "2027-03-10",
    startTime: "10:40",
    endDate: null,
    endTime: null,
    locator: "X7K2PQ",
    notes: null,
    price: { amountMinor: 64000, currency: "EUR" },
    code: null,
    visibility: "group",
    ...overrides,
  };
}
