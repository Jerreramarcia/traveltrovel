import { expect, it } from "vitest";
import { MINOR_UNITS, sumByCurrency } from "./money.js";

it("suma por divisa, en orden de primera aparición y sin nulls", () => {
  expect(
    sumByCurrency([
      { amountMinor: 600, currency: "EUR" },
      null,
      { amountMinor: 3000, currency: "JPY" },
      { amountMinor: 1800, currency: "EUR" },
    ]),
  ).toEqual([
    { amountMinor: 2400, currency: "EUR" },
    { amountMinor: 3000, currency: "JPY" },
  ]);
});

it("lista vacía o solo nulls da []", () => {
  expect(sumByCurrency([])).toEqual([]);
  expect(sumByCurrency([null, null])).toEqual([]);
});

it("unidades menores: 2 decimales salvo JPY", () => {
  expect(MINOR_UNITS).toEqual({ EUR: 2, USD: 2, GBP: 2, JPY: 0 });
});
