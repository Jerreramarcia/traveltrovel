import { describe, expect, it } from "vitest";
import { MINOR_UNITS, type Currency as SharedCurrency } from "@app/shared";
import { ERROR_CODES, ErrorResponseSchema } from "./errors.js";
import {
  PlaceSchema,
  PlaceSearchQuerySchema,
  ReversePlaceRequestSchema,
  TravelRequestSchema,
  TravelSchema,
} from "./lugares.js";
import { CURRENCIES, MAX_INPUT_MINOR, type Currency } from "./schemas.js";
import {
  StopCreateSchema,
  StopPatchSchema,
  StopSchema,
  TripCreateSchema,
  TripPatchSchema,
  TripSchema,
} from "./viajes.js";

const place = {
  name: "Torre Eiffel",
  address: null,
  lat: 48.8584,
  lng: 2.2945,
  source: "search",
  ref: null,
} as const;
const trip = { name: "París", destination: place, startDate: "2026-10-14", endDate: "2026-10-17" };
const stop = { dayNumber: 1, place };

describe("TripCreateSchema", () => {
  it("accepts a valid trip, with or without id", () => {
    expect(TripCreateSchema.safeParse(trip).success).toBe(true);
    const id = "8f14e45f-ceea-4e67-a1b4-0d7b7f0c3a11";
    expect(TripCreateSchema.parse({ ...trip, id }).id).toBe(id);
  });

  it("trims the name and rejects a blank one", () => {
    expect(TripCreateSchema.parse({ ...trip, name: "  París " }).name).toBe("París");
    expect(TripCreateSchema.safeParse({ ...trip, name: "   " }).success).toBe(false);
    expect(TripCreateSchema.safeParse({ ...trip, name: "x".repeat(81) }).success).toBe(false);
  });

  it("rejects impossible dates and an end before the start", () => {
    expect(TripCreateSchema.safeParse({ ...trip, startDate: "2026-02-30" }).success).toBe(false);
    expect(TripCreateSchema.safeParse({ ...trip, endDate: "2026-10-13" }).success).toBe(false);
    expect(TripCreateSchema.safeParse({ ...trip, endDate: "2026-10-14" }).success).toBe(true);
  });

  it("does not limit the length of the trip here (the domain does)", () => {
    expect(TripCreateSchema.safeParse({ ...trip, endDate: "2027-10-14" }).success).toBe(true);
  });
});

describe("TripPatchSchema", () => {
  it("is partial and only checks the order when both dates come", () => {
    expect(TripPatchSchema.safeParse({}).success).toBe(true);
    expect(TripPatchSchema.safeParse({ endDate: "2020-01-01" }).success).toBe(true);
    expect(
      TripPatchSchema.safeParse({ startDate: "2026-10-18", endDate: "2026-10-17" }).success,
    ).toBe(false);
  });
});

describe("StopCreateSchema", () => {
  it("accepts a minimal stop and a complete one", () => {
    expect(StopCreateSchema.safeParse(stop).success).toBe(true);
    expect(
      StopCreateSchema.safeParse({
        ...stop,
        startTime: "09:30",
        durationMinutes: 90,
        estimatedCost: { amountMinor: 1500, currency: "EUR" },
        notes: "Entradas compradas",
      }).success,
    ).toBe(true);
  });

  it("accepts a cost of 1 500 000 IDR (150 000 000 minor units)", () => {
    expect(
      StopCreateSchema.safeParse({
        ...stop,
        estimatedCost: { amountMinor: 150_000_000, currency: "IDR" },
      }).success,
    ).toBe(true);
  });

  it("requires place and dayNumber", () => {
    expect(StopCreateSchema.safeParse({ dayNumber: 1 }).success).toBe(false);
    expect(StopCreateSchema.safeParse({ place }).success).toBe(false);
  });

  it("rejects bad times, durations and costs", () => {
    for (const startTime of ["24:00", "9:30", "09:60", "09:30:00"]) {
      expect(StopCreateSchema.safeParse({ ...stop, startTime }).success).toBe(false);
    }
    expect(StopCreateSchema.safeParse({ ...stop, startTime: "23:59" }).success).toBe(true);
    for (const durationMinutes of [0, 1441, 1.5]) {
      expect(StopCreateSchema.safeParse({ ...stop, durationMinutes }).success).toBe(false);
    }
    for (const amountMinor of [1.5, -1, MAX_INPUT_MINOR + 1]) {
      expect(
        StopCreateSchema.safeParse({ ...stop, estimatedCost: { amountMinor, currency: "EUR" } })
          .success,
      ).toBe(false);
    }
    expect(
      StopCreateSchema.safeParse({ ...stop, estimatedCost: { amountMinor: 1, currency: "BGN" } })
        .success,
    ).toBe(false);
    expect(StopCreateSchema.safeParse({ ...stop, notes: "x".repeat(1001) }).success).toBe(false);
  });
});

describe("StopPatchSchema", () => {
  it("is partial, lets null clear a field and ignores id and dayNumber", () => {
    expect(StopPatchSchema.safeParse({}).success).toBe(true);
    expect(StopPatchSchema.parse({ startTime: null, notes: null })).toEqual({
      startTime: null,
      notes: null,
    });
    expect(StopPatchSchema.parse({ dayNumber: 2, id: "x" })).toEqual({});
  });
});

describe("PlaceSchema", () => {
  it("rejects coordinates out of range", () => {
    expect(PlaceSchema.safeParse({ ...place, lat: 91 }).success).toBe(false);
    expect(PlaceSchema.safeParse({ ...place, lng: -181 }).success).toBe(false);
    expect(PlaceSchema.safeParse({ ...place, lat: -90, lng: 180 }).success).toBe(true);
  });

  it("only knows the three sources", () => {
    expect(PlaceSchema.safeParse({ ...place, source: "manual" }).success).toBe(false);
  });
});

describe("TravelSchema", () => {
  it("needs at least one minute and walking mode", () => {
    const travel = { distanceMeters: 0, minutes: 1, mode: "walk", estimator: "straight-line" };
    expect(TravelSchema.safeParse(travel).success).toBe(true);
    expect(TravelSchema.safeParse({ ...travel, minutes: 0 }).success).toBe(false);
    expect(TravelSchema.safeParse({ ...travel, mode: "car" }).success).toBe(false);
  });
});

describe("PlaceSearchQuerySchema", () => {
  it("coerces query strings and defaults limit to 8", () => {
    expect(PlaceSearchQuerySchema.parse({ q: "museo", lat: "40.4", lng: "-3.7" })).toEqual({
      q: "museo",
      lat: 40.4,
      lng: -3.7,
      limit: 8,
    });
  });

  it("limits q to 3..200 and limit to 1..10", () => {
    expect(PlaceSearchQuerySchema.safeParse({ q: "ab" }).success).toBe(false);
    expect(PlaceSearchQuerySchema.safeParse({ q: "x".repeat(201) }).success).toBe(false);
    expect(PlaceSearchQuerySchema.safeParse({ q: "abc", limit: "0" }).success).toBe(false);
    expect(PlaceSearchQuerySchema.safeParse({ q: "abc", limit: "11" }).success).toBe(false);
  });
});

describe("empty coordinate query params", () => {
  it("treats an empty optional lat or lng of buscar as absent", () => {
    expect(PlaceSearchQuerySchema.parse({ q: "museo", lat: "", lng: "" })).toEqual({
      q: "museo",
      limit: 8,
    });
  });

  it("treats blank (whitespace) coordinates of buscar like empty ones", () => {
    expect(PlaceSearchQuerySchema.parse({ q: "museo", lat: " ", lng: "  " }).lat).toBeUndefined();
  });

  it("rejects a blank or textual coordinate of the optional pair of buscar", () => {
    expect(PlaceSearchQuerySchema.safeParse({ q: "museo", lat: "x", lng: "3" }).success).toBe(
      false,
    );
    expect(PlaceSearchQuerySchema.safeParse({ q: "museo", lat: "91", lng: "3" }).success).toBe(
      false,
    );
  });
});

describe("coordinates in a POST body", () => {
  it("accepts numbers in range and rejects missing, empty, textual or out-of-range values", () => {
    expect(ReversePlaceRequestSchema.safeParse({ lat: 90, lng: -180 }).success).toBe(true);
    for (const body of [
      { lng: 3 },
      { lat: "", lng: 3 },
      { lat: " ", lng: 3 },
      { lat: "3", lng: 3 },
      { lat: null, lng: 3 },
      { lat: 90.1, lng: 3 },
      { lat: 3, lng: -180.1 },
    ]) {
      expect(ReversePlaceRequestSchema.safeParse(body).success).toBe(false);
    }
  });

  it("requires the four numbers of traslado, in range", () => {
    const travel = { fromLat: 1, fromLng: 2, toLat: 3, toLng: 4 };
    expect(TravelRequestSchema.safeParse(travel).success).toBe(true);
    for (const key of Object.keys(travel)) {
      expect(TravelRequestSchema.safeParse({ ...travel, [key]: "" }).success).toBe(false);
      expect(TravelRequestSchema.safeParse({ ...travel, [key]: null }).success).toBe(false);
      expect(TravelRequestSchema.safeParse({ ...travel, [key]: 181 }).success).toBe(false);
    }
  });
});

describe("errors", () => {
  it("has the new codes", () => {
    for (const code of [
      "TRIP_DAYS_HAVE_STOPS",
      "ID_CONFLICT",
      "PLACES_UNAVAILABLE",
      "PLACE_LINK_UNRECOGNIZED",
    ]) {
      expect(ERROR_CODES).toContain(code);
    }
  });

  it("accepts optional details and stays compatible without them", () => {
    const base = { code: "TRIP_DAYS_HAVE_STOPS", message: "x" };
    expect(ErrorResponseSchema.safeParse({ error: base }).success).toBe(true);
    expect(
      ErrorResponseSchema.parse({ error: { ...base, details: { days: [3, 4] } } }).error.details,
    ).toEqual({ days: [3, 4] });
  });
});

describe("currencies", () => {
  it("match the ones @app/shared knows", () => {
    expect([...CURRENCIES].sort()).toEqual(Object.keys(MINOR_UNITS).sort());
  });

  it("are the same type in both packages", () => {
    const toShared = (c: Currency): SharedCurrency => c;
    const toContracts = (c: SharedCurrency): Currency => c;
    expect(toShared("EUR")).toBe("EUR");
    expect(toContracts("JPY")).toBe("JPY");
  });
});

describe("fase 6a: origen en el plan", () => {
  it("Stop and Trip carry sourcePlan and plan", () => {
    expect(StopSchema.shape).toHaveProperty("sourcePlan");
    expect(TripSchema.shape).toHaveProperty("plan");
    expect(StopSchema.shape.sourcePlan.safeParse(null).success).toBe(true);
    expect(
      TripSchema.shape.plan.safeParse({ planId: "x", title: "t", authorName: "a" }).success,
    ).toBe(false);
  });
});

describe("fase 6c: `travelNote`", () => {
  const full = {
    id: "8f14e45f-ceea-4e67-a1b4-0d7b7f0c3a11",
    dayNumber: 1,
    position: 0,
    place,
    startTime: null,
    durationMinutes: null,
    estimatedCost: null,
    notes: null,
    travelFromPrevious: null,
    sourcePlan: null,
  };
  it("StopSchema lo exige", () => {
    expect(StopSchema.safeParse(full).success).toBe(false);
    expect(StopSchema.safeParse({ ...full, travelNote: null }).success).toBe(true);
    expect(StopSchema.safeParse({ ...full, travelNote: "x".repeat(201) }).success).toBe(false);
  });
  it("las entradas de parada no lo aceptan", () => {
    expect(StopCreateSchema.parse({ ...stop, travelNote: "x" })).not.toHaveProperty("travelNote");
    expect(StopPatchSchema.parse({ travelNote: "x" })).not.toHaveProperty("travelNote");
  });
});
