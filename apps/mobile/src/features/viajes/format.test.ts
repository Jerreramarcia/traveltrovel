import { formatDuration, formatStopTime, formatTravel } from "./format";

describe("formatTravel", () => {
  it("keeps the minutes above 3 km when asked to (Hoy)", () => {
    expect(formatTravel({ distanceMeters: 5400, minutes: 70 }, { alwaysMinutes: true })).toBe(
      "≈ 5,4 km · 70 min a pie",
    );
  });

  it("shows distance and minutes up to 3 km", () => {
    expect(formatTravel({ distanceMeters: 1200, minutes: 15 })).toBe("≈ 1,2 km · 15 min a pie");
  });
  it("shows only the distance above 3 km", () => {
    expect(formatTravel({ distanceMeters: 5400, minutes: 68 })).toBe("≈ 5,4 km");
  });
  it("still shows minutes at exactly 3 km", () => {
    expect(formatTravel({ distanceMeters: 3000, minutes: 40 })).toBe("≈ 3 km · 40 min a pie");
  });
  it("uses metres under a kilometre", () => {
    expect(formatTravel({ distanceMeters: 450, minutes: 7 })).toBe("≈ 450 m · 7 min a pie");
  });
});

describe("formatDuration", () => {
  it.each([
    [45, "45 min"],
    [60, "1 h"],
    [90, "1 h 30"],
    [135, "2 h 15"],
  ])("formats %d minutes as %s", (minutes, expected) => {
    expect(formatDuration(minutes)).toBe(expected);
  });
});

describe("formatStopTime", () => {
  it("shows the range when there is a start time and a duration", () => {
    expect(formatStopTime("15:30", 75)).toBe("15:30 – 16:45");
  });
  it("shows only the start without a duration", () => {
    expect(formatStopTime("09:00", null)).toBe("09:00");
  });
  it("wraps nothing past midnight: the end is capped at 23:59", () => {
    expect(formatStopTime("23:00", 120)).toBe("23:00 – 23:59");
  });
  it("is null without a start time", () => {
    expect(formatStopTime(null, 60)).toBeNull();
  });
});
