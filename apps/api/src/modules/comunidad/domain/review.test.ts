import { DomainError } from "@app/shared";
import { describe, expect, it } from "vitest";
import { decodeCursor, encodeCursor, normalizeContent, summaryOf, tripMonth } from "./review.js";

const content = { stars: 4, tags: [], text: null, media: [] };

describe("normalizeContent", () => {
  it("trims the text, turns an empty one into null and removes repeated tags", () => {
    expect(
      normalizeContent({
        ...content,
        tags: ["exact_times", "exact_times", "unrealistic"],
        text: "  Muy bien  ",
      }),
    ).toEqual({ ...content, tags: ["exact_times", "unrealistic"], text: "Muy bien" });
    expect(normalizeContent({ ...content, text: "   " }).text).toBeNull();
  });

  it("refuses stars out of 1..5, unknown tags, 1001 characters and 7 photos with a 400", () => {
    const bad = [
      { ...content, stars: 0 },
      { ...content, stars: 4.5 },
      { ...content, tags: ["bonito"] },
      { ...content, text: "x".repeat(1001) },
      { ...content, media: Array.from({ length: 7 }, () => ({ kind: "upload", mediaId: "m" })) },
    ];
    for (const input of bad) {
      expect(() => normalizeContent(input as never)).toThrow(DomainError);
      try {
        normalizeContent(input as never);
      } catch (error) {
        expect(error).toMatchObject({ code: "INVALID_REQUEST", status: 400 });
      }
    }
    expect(normalizeContent({ ...content, text: "x".repeat(1000) }).text).toHaveLength(1000);
  });
});

describe("summaryOf", () => {
  it("averages the visible stars and has no average without reviews", () => {
    expect(summaryOf({ 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 })).toEqual({
      average: null,
      count: 0,
      histogram: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
    });
    expect(summaryOf({ 1: 0, 2: 0, 3: 1, 4: 1, 5: 1 })).toMatchObject({ average: 4, count: 3 });
    // Sin redondear: la app lo muestra con 1 decimal.
    expect(summaryOf({ 1: 0, 2: 0, 3: 0, 4: 2, 5: 1 }).average).toBeCloseTo(4.3333, 3);
  });
});

describe("tripMonth and cursors", () => {
  it("the month is the one the trip started", () => {
    expect(tripMonth({ tripStartDate: "2027-10-30" })).toBe("2027-10");
  });

  it("a cursor round-trips and a broken one is a 400", () => {
    const at = new Date("2027-10-20T10:00:00.000Z");
    const id = "50000000-0000-4000-8000-000000000001";
    expect(decodeCursor(encodeCursor({ createdAt: at, id }))).toEqual({ createdAt: at, id });
    expect(() => decodeCursor("no-vale")).toThrow(DomainError);
  });
});
