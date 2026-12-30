import { describe, expect, it } from "vitest";
import { canReview, localDate, type EligibleTrip } from "./eligibility.js";

const TOKYO = "Asia/Tokyo";
// 00:30 del 14 de octubre en Tokio son las 15:30 del 13 en UTC (y las 17:30 en Madrid).
const TOKYO_MIDNIGHT_AND_A_HALF = Date.parse("2027-10-13T15:30:00Z");

const trip = (overrides: Partial<EligibleTrip> = {}): EligibleTrip => ({
  tripId: "20000000-0000-4000-8000-000000000001",
  startDate: "2027-10-14",
  endDate: "2027-10-17",
  timeZone: TOKYO,
  role: "traveler",
  leftAt: null,
  planVersion: 1,
  ...overrides,
});

describe("localDate", () => {
  it("is the date in the trip's time zone, not in UTC", () => {
    expect(localDate(TOKYO_MIDNIGHT_AND_A_HALF, TOKYO)).toBe("2027-10-14");
    expect(localDate(TOKYO_MIDNIGHT_AND_A_HALF, "Europe/Madrid")).toBe("2027-10-13");
    expect(localDate(TOKYO_MIDNIGHT_AND_A_HALF, "UTC")).toBe("2027-10-13");
  });
});

describe("canReview", () => {
  it("a traveler whose trip starts today in Tokyo can review at 00:30 Tokyo time", () => {
    const t = trip();
    expect(canReview([t], TOKYO_MIDNIGHT_AND_A_HALF, false)).toEqual({ allowed: true, trip: t });
  });

  it("a viewer or a guest has not traveled", () => {
    for (const role of ["viewer", "guest"] as const) {
      expect(canReview([trip({ role })], TOKYO_MIDNIGHT_AND_A_HALF, false)).toEqual({
        allowed: false,
        reason: "not_traveled",
      });
    }
  });

  it("an organizer and a spender can review", () => {
    for (const role of ["organizer", "spender"] as const) {
      expect(canReview([trip({ role })], TOKYO_MIDNIGHT_AND_A_HALF, false)).toMatchObject({
        allowed: true,
      });
    }
  });

  it("leaving before the start does not count; leaving on the start day does", () => {
    // 23:00 del 13 en Tokio: el día antes de empezar.
    const before = trip({ leftAt: "2027-10-13T14:00:00.000Z" });
    expect(canReview([before], TOKYO_MIDNIGHT_AND_A_HALF + 86_400_000, false)).toEqual({
      allowed: false,
      reason: "not_traveled",
    });
    // 00:10 del 14 en Tokio, aunque en UTC aún sea el 13.
    const onStart = trip({ leftAt: "2027-10-13T15:10:00.000Z" });
    expect(canReview([onStart], TOKYO_MIDNIGHT_AND_A_HALF + 86_400_000, false)).toMatchObject({
      allowed: true,
    });
  });

  it("a trip that starts tomorrow has not started", () => {
    expect(
      canReview([trip({ startDate: "2027-10-15" })], TOKYO_MIDNIGHT_AND_A_HALF, false),
    ).toEqual({ allowed: false, reason: "not_started" });
  });

  it("without trips the person has not traveled", () => {
    expect(canReview([], TOKYO_MIDNIGHT_AND_A_HALF, false)).toEqual({
      allowed: false,
      reason: "not_traveled",
    });
  });

  it("the author never reviews", () => {
    expect(canReview([trip()], TOKYO_MIDNIGHT_AND_A_HALF, true)).toEqual({
      allowed: false,
      reason: "author",
    });
  });

  it("with several trips it picks the earliest that counts", () => {
    const later = trip({ tripId: "20000000-0000-4000-8000-000000000002", startDate: "2027-10-14" });
    const earlier = trip({
      tripId: "20000000-0000-4000-8000-000000000003",
      startDate: "2026-05-01",
    });
    const viewer = trip({
      tripId: "20000000-0000-4000-8000-000000000004",
      startDate: "2025-01-01",
      role: "viewer",
    });
    expect(canReview([later, viewer, earlier], TOKYO_MIDNIGHT_AND_A_HALF, false)).toEqual({
      allowed: true,
      trip: earlier,
    });
  });
});
