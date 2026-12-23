import {
  estimateConverted,
  formatRate,
  formatLocalDate,
  formatLocalTime,
  parseLocalDateTime,
} from "./expenseDraft";

describe("estimateConverted", () => {
  it("converts to the target minor unit rounding half up", () => {
    // 5.000 JPY a EUR con 0,006152741 son 30,76 €.
    expect(estimateConverted(5000, "JPY", "0.006152741000", "EUR")).toBe(3076);
    // 10,00 EUR a JPY con 162,53 son 1625 ¥ (sin céntimos).
    expect(estimateConverted(1000, "EUR", "162.530000000000", "JPY")).toBe(1625);
    expect(estimateConverted(1, "EUR", "0.500000000000", "EUR")).toBe(1);
  });

  it("is null without a usable rate", () => {
    expect(estimateConverted(1000, "USD", "no", "EUR")).toBeNull();
  });
});

describe("formatRate", () => {
  it("shows 4 decimals, more for tiny rates, and trims trailing zeros down to 2", () => {
    expect(formatRate("0.006152741000")).toBe("0,0062");
    expect(formatRate("0.000650000000")).toBe("0,00065");
    expect(formatRate("162.530000000000")).toBe("162,53");
    expect(formatRate("1.000000000000")).toBe("1,00");
    expect(formatRate("1.085249999999")).toBe("1,0852");
  });
});

describe("local date and time", () => {
  it("round-trips what it formats", () => {
    const date = new Date(2030, 9, 14, 15, 30);
    expect(formatLocalDate(date)).toBe("14/10/2030");
    expect(formatLocalTime(date)).toBe("15:30");
    expect(parseLocalDateTime("14/10/2030", "15:30")?.getTime()).toBe(date.getTime());
  });

  it("rejects dates and times that do not exist", () => {
    expect(parseLocalDateTime("31/02/2030", "10:00")).toBeNull();
    expect(parseLocalDateTime("14/10/2030", "25:00")).toBeNull();
    expect(parseLocalDateTime("hoy", "10:00")).toBeNull();
  });
});
