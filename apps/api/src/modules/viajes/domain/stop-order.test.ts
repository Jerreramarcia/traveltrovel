import { describe, expect, it } from "vitest";
import type { Stop } from "./trip.js";
import { fitsInPlace, insertByTime, moveStop, renumber } from "./stop-order.js";

const AT = new Date("2026-09-01T10:00:00Z");

function stop(name: string, startTime: string | null, dayNumber = 1): Stop {
  return {
    id: name,
    tripId: "trip",
    dayNumber,
    position: 0,
    place: { lat: 35, lng: 135, name, address: null, source: "map", ref: null },
    startTime,
    durationMinutes: null,
    estimatedCost: null,
    notes: null,
    travelFromPrevious: null,
    travelNote: null,
    sourcePlan: null,
    createdAt: AT,
    updatedAt: AT,
  };
}

const A = stop("A", "09:00");
const B = stop("B", "11:00");
const C = stop("C", null);
const D = stop("D", "17:00");
const DAY = [A, B, C, D];

const summary = (day: Stop[]) => day.map((s) => `${s.id}${s.startTime ? ` ${s.startTime}` : ""}`);

describe("insertByTime", () => {
  it("puts a stop without a time at the end", () => {
    expect(summary(insertByTime(DAY, stop("N", null)))).toEqual([
      "A 09:00",
      "B 11:00",
      "C",
      "D 17:00",
      "N",
    ]);
  });

  it("puts a timed stop right before the first one with a later time", () => {
    expect(summary(insertByTime(DAY, stop("N", "13:00")))).toEqual([
      "A 09:00",
      "B 11:00",
      "C",
      "N 13:00",
      "D 17:00",
    ]);
  });

  it("puts it after stops with the same time and at the end when none is later", () => {
    expect(summary(insertByTime(DAY, stop("N", "11:00")))).toEqual([
      "A 09:00",
      "B 11:00",
      "C",
      "N 11:00",
      "D 17:00",
    ]);
    expect(summary(insertByTime(DAY, stop("N", "23:00"))).at(-1)).toBe("N 23:00");
  });

  it("does not mutate the day it receives", () => {
    insertByTime(DAY, stop("N", "13:00"));
    expect(DAY).toHaveLength(4);
  });
});

describe("moveStop", () => {
  it("drops D first: it loses its time because A at 09:00 comes after it", () => {
    expect(summary(moveStop(DAY, D, 0))).toEqual(["D", "A 09:00", "B 11:00", "C"]);
  });

  it("keeps 11:00 for B behind C: the timed neighbours still fit", () => {
    expect(summary(moveStop(DAY, B, 2))).toEqual(["A 09:00", "C", "B 11:00", "D 17:00"]);
  });

  it("clears A when it goes behind D", () => {
    expect(summary(moveStop(DAY, A, 3))).toEqual(["B 11:00", "C", "D 17:00", "A"]);
  });

  it("keeps a time that falls between 11:00 and 12:00, and equal times fit", () => {
    const first = stop("P", "11:00");
    const last = stop("Q", "12:00");
    const moving = stop("M", "11:00");
    expect(summary(moveStop([first, last, moving], moving, 1))).toEqual([
      "P 11:00",
      "M 11:00",
      "Q 12:00",
    ]);
    expect(summary(moveStop([first, last, moving], moving, 0))).toEqual([
      "M 11:00",
      "P 11:00",
      "Q 12:00",
    ]);
  });

  it("looks at the nearest timed stop, skipping untimed ones", () => {
    expect(summary(moveStop([A, C, D], D, 2))).toEqual(["A 09:00", "C", "D 17:00"]);
    expect(summary(moveStop([C, A, D], D, 0))).toEqual(["D", "C", "A 09:00"]);
  });

  it("never gives a time to an untimed stop and moves it freely", () => {
    expect(summary(moveStop(DAY, C, 0))).toEqual(["C", "A 09:00", "B 11:00", "D 17:00"]);
  });

  it("puts a stop that is not in the day (another day) at the index, clamped to the end", () => {
    const other = stop("E", "18:00", 2);
    expect(summary(moveStop(DAY, other, 99))).toEqual([
      "A 09:00",
      "B 11:00",
      "C",
      "D 17:00",
      "E 18:00",
    ]);
  });
});

describe("renumber", () => {
  it("numbers the positions 0..n-1 in order", () => {
    expect(renumber([D, A, C]).map((s) => [s.id, s.position])).toEqual([
      ["D", 0],
      ["A", 1],
      ["C", 2],
    ]);
  });
});

describe("fitsInPlace", () => {
  it("is true when the nearest timed neighbours allow the time, equal times included", () => {
    const x = stop("X", "10:00");
    expect(fitsInPlace([A, x, stop("Y", null)], x)).toBe(true);
    const same = stop("X", "11:00");
    expect(fitsInPlace([A, same, B], same)).toBe(true);
  });

  it("is false when a timed neighbour is out of order, and for a stop not in the day", () => {
    const late = stop("X", "18:00");
    expect(fitsInPlace([A, late, D], late)).toBe(false);
    expect(fitsInPlace([A, D], late)).toBe(false);
  });
});
