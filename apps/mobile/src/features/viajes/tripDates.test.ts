import { dayMonth, formatDateRange, listDays, tripPhase } from "./tripDates";

describe("formatDateRange", () => {
  it("joins days of the same month", () => {
    expect(formatDateRange("2026-10-14", "2026-10-17")).toBe("14–17 oct 2026");
  });
  it("names both months when they differ", () => {
    expect(formatDateRange("2026-10-30", "2026-11-02")).toBe("30 oct – 2 nov 2026");
  });
  it("names both years across New Year", () => {
    expect(formatDateRange("2026-12-30", "2027-01-02")).toBe("30 dic 2026 – 2 ene 2027");
  });
  it("shows one day alone", () => {
    expect(formatDateRange("2026-10-14", "2026-10-14")).toBe("14 oct 2026");
  });
});

describe("dayMonth", () => {
  it("says the day and the short month, without the year", () => {
    expect(dayMonth("2026-12-30")).toBe("30 dic");
    expect(dayMonth("2027-01-01")).toBe("1 ene");
  });
});

describe("listDays", () => {
  it("joins with commas and «y»", () => {
    expect(listDays([3])).toBe("3");
    expect(listDays([3, 4])).toBe("3 y 4");
    expect(listDays([2, 3, 4])).toBe("2, 3 y 4");
  });
});

describe("tripPhase", () => {
  // El teléfono está en otra zona: el estado sale de la zona del viaje.
  const trip = { startDate: "2026-10-14", endDate: "2026-10-17", timeZone: "Asia/Tokyo" };
  it("is ongoing on day 1 when it is already the 14th in Tokyo but the 13th in Madrid", () => {
    const now = new Date("2026-10-13T16:30:00Z");
    expect(tripPhase(trip, now)).toEqual({ status: "ongoing", day: 1, daysToStart: null });
  });
  it("counts days to the start with the trip's own clock", () => {
    const now = new Date("2026-10-11T16:30:00Z"); // 12 oct 01:30 en Tokio
    expect(tripPhase(trip, now)).toEqual({ status: "upcoming", day: null, daysToStart: 2 });
  });
  it("is past after the end", () => {
    expect(tripPhase(trip, new Date("2026-10-20T00:00:00Z")).status).toBe("past");
  });
});
