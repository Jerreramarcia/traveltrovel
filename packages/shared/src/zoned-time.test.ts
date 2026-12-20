import { describe, expect, it } from "vitest";
import {
  addDays,
  dayNumberOn,
  daysBetween,
  minutesUntil,
  nowAndNext,
  nowInZone,
  tripStatus,
} from "./zoned-time.js";

describe("nowInZone", () => {
  const instant = new Date("2026-10-13T16:30:00Z");
  it("usa la zona pedida, no la del proceso", () => {
    expect(nowInZone("Asia/Tokyo", instant)).toEqual({ date: "2026-10-14", time: "01:30" });
    expect(nowInZone("Europe/Madrid", instant)).toEqual({ date: "2026-10-13", time: "18:30" });
  });
  it("cambio de hora en Lisboa (25 oct 2026)", () => {
    expect(nowInZone("Europe/Lisbon", new Date("2026-10-25T00:30:00Z")).time).toBe("01:30");
    expect(nowInZone("Europe/Lisbon", new Date("2026-10-25T01:30:00Z")).time).toBe("01:30");
  });
  it("medianoche es 00:00, nunca 24:00", () => {
    expect(nowInZone("UTC", new Date("2026-10-13T00:05:00Z"))).toEqual({
      date: "2026-10-13",
      time: "00:05",
    });
  });
});

describe("fechas", () => {
  it("daysBetween cruza febrero y marzo", () => {
    expect(daysBetween("2026-02-27", "2026-03-01")).toBe(2);
    expect(daysBetween("2026-03-01", "2026-02-27")).toBe(-2);
  });
  it("addDays suma, resta y cruza meses", () => {
    expect(addDays("2026-02-27", 2)).toBe("2026-03-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDays("2026-10-25", 0)).toBe("2026-10-25");
  });
});

describe("tripStatus y dayNumberOn", () => {
  const trip = { startDate: "2026-10-14", endDate: "2026-10-17" };
  it("estado", () => {
    expect(tripStatus(trip, "2026-10-13")).toBe("upcoming");
    expect(tripStatus(trip, "2026-10-14")).toBe("ongoing");
    expect(tripStatus(trip, "2026-10-17")).toBe("ongoing");
    expect(tripStatus(trip, "2026-10-18")).toBe("past");
  });
  it("número de día", () => {
    expect(dayNumberOn(trip, "2026-10-16")).toBe(3);
    expect(dayNumberOn(trip, "2026-10-14")).toBe(1);
    expect(dayNumberOn(trip, "2026-10-17")).toBe(4);
    expect(dayNumberOn(trip, "2026-10-13")).toBeNull();
    expect(dayNumberOn(trip, "2026-10-18")).toBeNull();
  });
});

describe("nowAndNext", () => {
  const stops = [
    { id: "A", startTime: "09:00", durationMinutes: 60 },
    { id: "B", startTime: null, durationMinutes: null },
    { id: "C", startTime: "11:00", durationMinutes: null },
    { id: "D", startTime: "14:00", durationMinutes: null },
  ];
  it.each([
    ["09:30", "A", "C"],
    ["10:15", null, "C"],
    ["12:00", "C", "D"],
    ["08:00", null, "A"],
    ["15:00", "D", null],
  ])("a las %s", (time, nowId, nextId) => {
    expect(nowAndNext(stops, time)).toEqual({ nowId, nextId });
  });
  it("las sin hora nunca son Ahora ni Después", () => {
    expect(nowAndNext([{ id: "X", startTime: null, durationMinutes: 30 }], "10:00")).toEqual({
      nowId: null,
      nextId: null,
    });
  });
  it("la hora de inicio exacta ya es Ahora; el fin exacto no", () => {
    expect(nowAndNext(stops, "09:00").nowId).toBe("A");
    expect(nowAndNext(stops, "10:00").nowId).toBeNull();
  });
});

describe("minutesUntil", () => {
  it("minutos entre dos horas", () => {
    expect(minutesUntil("09:30", "11:00")).toBe(90);
    expect(minutesUntil("11:00", "09:30")).toBe(-90);
  });
});
