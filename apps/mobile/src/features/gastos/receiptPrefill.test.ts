import { prefillFromParams, prefillToParams } from "./receiptPrefill";

describe("receiptPrefill", () => {
  it("carries a reading through the route params and back", () => {
    const reading = {
      amount: { amountMinor: 5600, currency: "JPY" as const },
      merchant: "Gion Tea House",
      date: "2030-10-14",
    };
    expect(prefillFromParams(prefillToParams(reading))).toEqual(reading);
  });

  it("keeps what was not read as null", () => {
    const reading = { amount: null, merchant: "Gion Tea House", date: null };
    expect(prefillFromParams(prefillToParams(reading))).toEqual(reading);
  });

  it("is undefined when the route has no reading", () => {
    expect(prefillFromParams({})).toBeUndefined();
  });

  it("drops an amount that is not whole minor units or has an unknown currency", () => {
    expect(prefillFromParams({ amountMinor: "12.5", currency: "EUR", merchant: "Bar" })).toEqual({
      amount: null,
      merchant: "Bar",
      date: null,
    });
    expect(prefillFromParams({ amountMinor: "1250", currency: "XXX", merchant: "Bar" })).toEqual({
      amount: null,
      merchant: "Bar",
      date: null,
    });
    expect(prefillFromParams({ amountMinor: "0", currency: "EUR" })).toBeUndefined();
  });

  it("drops a date that is not YYYY-MM-DD", () => {
    expect(prefillFromParams({ merchant: "Bar", date: "ayer" })).toEqual({
      amount: null,
      merchant: "Bar",
      date: null,
    });
  });
});
