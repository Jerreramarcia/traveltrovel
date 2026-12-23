import { describe, expect, it } from "vitest";
import {
  BOOKING_FILE_MAX_BYTES,
  BOOKING_MAX_FILES,
  BookingInputSchema,
  createBookingRoute,
  uploadBookingFileRoute,
  getBookingFileRoute,
} from "./index.js";

const base = {
  kind: "flight",
  title: "Vuelo a Lisboa",
  startDate: "2026-12-23",
  startTime: "10:30",
  endDate: "2026-12-24",
  endTime: null,
  locator: null,
  notes: null,
  price: null,
  code: null,
  visibility: "group",
} as const;

describe("BookingInputSchema", () => {
  it("accepts a valid booking, with and without id", () => {
    expect(BookingInputSchema.safeParse(base).success).toBe(true);
    const id = "3f1c2a52-6f0e-4d7c-9a56-2a3b4c5d6e7f";
    expect(BookingInputSchema.safeParse({ ...base, id }).success).toBe(true);
  });
  it("rejects endDate before startDate", () => {
    expect(BookingInputSchema.safeParse({ ...base, endDate: "2026-12-22" }).success).toBe(false);
  });
  it("rejects invalid time", () => {
    expect(BookingInputSchema.safeParse({ ...base, startTime: "25:00" }).success).toBe(false);
  });
  it("rejects empty code text", () => {
    const code = { text: "", format: "qr" };
    expect(BookingInputSchema.safeParse({ ...base, code }).success).toBe(false);
    expect(
      BookingInputSchema.safeParse({ ...base, code: { text: "abc", format: "qr" } }).success,
    ).toBe(true);
  });
});

describe("limit and routes", () => {
  it("exports limits", () => {
    expect(BOOKING_FILE_MAX_BYTES).toBe(10_485_760);
    expect(BOOKING_MAX_FILES).toBe(5);
  });
  it("documents errors", () => {
    expect(Object.keys(createBookingRoute.responses)).toEqual(
      expect.arrayContaining(["201", "404", "409"]),
    );
    expect(Object.keys(uploadBookingFileRoute.responses)).toEqual(
      expect.arrayContaining(["201", "404", "409", "413", "415", "422"]),
    );
    expect(Object.keys(getBookingFileRoute.responses)).toEqual(
      expect.arrayContaining(["200", "404"]),
    );
  });
});
