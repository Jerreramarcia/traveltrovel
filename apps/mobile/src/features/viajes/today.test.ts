import { leaveInMinutes, roundCoordinate } from "./today";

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
