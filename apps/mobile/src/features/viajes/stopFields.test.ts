import { parseStopFields } from "./stopFields";

const blank = { startTime: "", duration: "", cost: "", currency: "EUR" as const, notes: "" };

describe("parseStopFields", () => {
  it("turns blank fields into nulls", () => {
    expect(parseStopFields(blank)).toEqual({
      ok: true,
      value: { startTime: null, durationMinutes: null, estimatedCost: null, notes: null },
    });
  });

  it("parses time, duration, cost in major units and notes", () => {
    expect(
      parseStopFields({
        startTime: " 09:30 ",
        duration: "90",
        cost: "12,50",
        currency: "EUR",
        notes: " Llevar efectivo ",
      }),
    ).toEqual({
      ok: true,
      value: {
        startTime: "09:30",
        durationMinutes: 90,
        estimatedCost: { amountMinor: 1250, currency: "EUR" },
        notes: "Llevar efectivo",
      },
    });
  });

  it("accepts 1 500 000 IDR (the old cap broke the rupiah)", () => {
    const parsed = parseStopFields({ ...blank, cost: "1500000", currency: "IDR" });
    expect(parsed).toMatchObject({
      ok: true,
      value: { estimatedCost: { amountMinor: 150_000_000, currency: "IDR" } },
    });
  });

  it("uses the currency's minor units (JPY has none)", () => {
    const parsed = parseStopFields({ ...blank, cost: "3000", currency: "JPY" });
    expect(parsed).toMatchObject({
      ok: true,
      value: { estimatedCost: { amountMinor: 3000, currency: "JPY" } },
    });
  });

  it.each([
    [{ startTime: "9:30" }, "startTime"],
    [{ startTime: "24:00" }, "startTime"],
    [{ duration: "0" }, "duration"],
    [{ duration: "1441" }, "duration"],
    [{ duration: "1.5" }, "duration"],
    [{ cost: "abc" }, "cost"],
    [{ cost: "-3" }, "cost"],
    [{ cost: "12,345" }, "cost"],
    [{ cost: "3,5", currency: "JPY" as const }, "cost"],
    [{ cost: "10000000001" }, "cost"],
    [{ notes: "x".repeat(1001) }, "notes"],
  ])("rejects %j", (patch, field) => {
    const parsed = parseStopFields({ ...blank, ...patch });
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(Object.keys(parsed.errors)).toContain(field);
  });
});
