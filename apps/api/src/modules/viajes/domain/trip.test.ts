import { DomainError } from "@app/shared";
import { describe, expect, it } from "vitest";
import { MAX_TRIP_DAYS, validateTripDates } from "./trip.js";

describe("validateTripDates", () => {
  it("accepts a single day", () => {
    expect(() => {
      validateTripDates("2026-10-14", "2026-10-14");
    }).not.toThrow();
  });

  it("accepts exactly 90 days", () => {
    expect(MAX_TRIP_DAYS).toBe(90);
    // 2026-01-01 + 89 días = 2026-03-31: son 90 días contando ambos extremos.
    expect(() => {
      validateTripDates("2026-01-01", "2026-03-31");
    }).not.toThrow();
  });

  it("rejects 91 days with a 400 INVALID_REQUEST", () => {
    const run = () => {
      validateTripDates("2026-01-01", "2026-04-01");
    };
    expect(run).toThrow(DomainError);
    expect(run).toThrow(expect.objectContaining({ code: "INVALID_REQUEST", status: 400 }));
  });

  it("rejects an end date before the start date", () => {
    expect(() => {
      validateTripDates("2026-10-14", "2026-10-13");
    }).toThrow(expect.objectContaining({ code: "INVALID_REQUEST", status: 400 }));
  });
});
