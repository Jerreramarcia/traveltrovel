import { leaveInMinutes, pickNowAndNext, roundCoordinate } from "./today";

describe("leaveInMinutes", () => {
  it("is negative when the person should already have left", () => {
    expect(leaveInMinutes("13:22", "13:30", 12)).toBe(-4);
  });

  it("is the minutes left before having to leave", () => {
    expect(leaveInMinutes("13:00", "13:30", 12)).toBe(18);
  });

  it("is zero when it is exactly time to leave", () => {
    expect(leaveInMinutes("13:18", "13:30", 12)).toBe(0);
  });
});

describe("roundCoordinate", () => {
  it("keeps three decimals (about 110 m)", () => {
    expect(roundCoordinate(35.011634)).toBe(35.012);
    expect(roundCoordinate(-135.7681)).toBe(-135.768);
  });
});

describe("pickNowAndNext", () => {
  const s = (id: string, startTime: string | null, durationMinutes: number | null = null) => ({
    id,
    startTime,
    durationMinutes,
  });
  const none = new Set<string>();

  it("shows an untimed stop between timed ones as «Después»", () => {
    const stops = [s("a", "09:00", 60), s("u", null), s("c", "15:00")];
    expect(pickNowAndNext(stops, "10:30", none)).toEqual({ current: null, next: stops[1] });
  });

  it("with only untimed stops, the first one is «Después»", () => {
    const stops = [s("u1", null), s("u2", null)];
    expect(pickNowAndNext(stops, "10:30", none)).toEqual({ current: null, next: stops[0] });
  });

  it("does not bring back a stop that ended when skipping the current one", () => {
    const stops = [s("a", "10:00"), s("b", "13:30", 60), s("c", "15:30")];
    expect(pickNowAndNext(stops, "13:45", new Set(["b"]))).toEqual({
      current: null,
      next: stops[2],
    });
  });
});
