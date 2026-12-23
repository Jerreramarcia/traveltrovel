import { describe, expect, it } from "vitest";
import {
  CURRENCIES,
  MINOR_UNITS,
  formatAmount,
  formatMoney,
  parseAmount,
  splitEqually,
  sumByCurrency,
} from "./money.js";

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

describe("divisas", () => {
  it("son las 30 que publica Frankfurter, con las cuatro de siempre primero", () => {
    expect(CURRENCIES).toHaveLength(30);
    expect(CURRENCIES.slice(0, 4)).toEqual(["EUR", "USD", "GBP", "JPY"]);
    expect(CURRENCIES).not.toContain("BGN");
    expect(new Set(CURRENCIES).size).toBe(30);
  });

  it("unidades menores: 0 en JPY, KRW e ISK y 2 en el resto", () => {
    expect(MINOR_UNITS.ISK).toBe(0);
    expect(MINOR_UNITS.JPY).toBe(0);
    expect(MINOR_UNITS.KRW).toBe(0);
    expect(MINOR_UNITS.CHF).toBe(2);
    expect(Object.keys(MINOR_UNITS).sort()).toEqual([...CURRENCIES].sort());
    for (const code of CURRENCIES) {
      expect(MINOR_UNITS[code]).toBe(["JPY", "KRW", "ISK"].includes(code) ? 0 : 2);
    }
  });
});

describe("parseAmount", () => {
  it.each([
    ["1.234,56", "EUR", 123456],
    ["12,5", "EUR", 1250],
    ["12.50", "EUR", 1250],
    [" 7 ", "EUR", 700],
    ["5.600", "JPY", 5600],
    ["1.234.567", "JPY", 1234567],
    ["1,234.56", "EUR", 123456],
    ["1.234", "USD", null],
    ["0,05", "EUR", 5],
    ["5600", "JPY", 5600],
    ["0,50", "EUR", 50],
    ["12.000", "JPY", 12000],
  ] as const)("%j en %s da %j", (text, currency, expected) => {
    expect(parseAmount(text, currency)).toBe(expected);
  });

  it.each([
    ["0", "EUR"],
    ["0.500", "JPY"],
    ["007", "EUR"],
    ["05,50", "EUR"],
    ["0,00", "EUR"],
    ["12,345", "EUR"],
    ["12,5", "JPY"],
    ["5,600", "JPY"],
    ["", "EUR"],
    ["abc", "EUR"],
    ["-5", "EUR"],
    ["12,", "EUR"],
    [",5", "EUR"],
    ["1,2,3", "EUR"],
    ["1.2.3", "EUR"],
    ["12 €", "EUR"],
    ["99999999999999999999", "EUR"],
  ] as const)("%j en %s da null", (text, currency) => {
    expect(parseAmount(text, currency)).toBeNull();
  });
});

describe("formatMoney", () => {
  it.each([
    [{ amountMinor: 1800, currency: "JPY" as const }, "1.800 ¥"],
    [{ amountMinor: 1090, currency: "EUR" as const }, "10,90 €"],
    [{ amountMinor: 123456789, currency: "EUR" as const }, "1.234.567,89 €"],
    [{ amountMinor: 1250, currency: "CHF" as const }, "12,50 CHF"],
    [{ amountMinor: 600, currency: "EUR" as const }, "6,00 €"],
    [{ amountMinor: 999, currency: "USD" as const }, "9,99 US$"],
    [{ amountMinor: 3000, currency: "JPY" as const }, "3.000 ¥"],
    [{ amountMinor: 100000, currency: "EUR" as const }, "1.000,00 €"],
    [{ amountMinor: 99900, currency: "EUR" as const }, "999,00 €"],
    [{ amountMinor: 5, currency: "EUR" as const }, "0,05 €"],
    [{ amountMinor: 0, currency: "EUR" as const }, "0,00 €"],
    [{ amountMinor: -1090, currency: "EUR" as const }, "-10,90 €"],
    [{ amountMinor: 5600, currency: "KRW" as const }, "5.600 ₩"],
  ])("%j da %s", (money, expected) => {
    expect(formatMoney(money)).toBe(expected);
  });

  it("formatAmount es el número sin símbolo", () => {
    expect(formatAmount({ amountMinor: 123456, currency: "EUR" })).toBe("1.234,56");
    expect(formatAmount({ amountMinor: 5600, currency: "JPY" })).toBe("5.600");
  });
});

describe("splitEqually", () => {
  it("reparte el resto de una en una desde el principio", () => {
    expect(splitEqually(1000, 3)).toEqual([334, 333, 333]);
    expect(splitEqually(1, 3)).toEqual([1, 0, 0]);
    expect(splitEqually(1000, 4)).toEqual([250, 250, 250, 250]);
    expect(splitEqually(0, 2)).toEqual([0, 0]);
  });

  it("las partes siempre suman el total", () => {
    for (const [total, count] of [
      [9999, 7],
      [1, 5],
      [100, 3],
    ] as const) {
      expect(splitEqually(total, count).reduce((a, b) => a + b, 0)).toBe(total);
    }
  });

  it("rechaza un número de partes que no sea entero positivo", () => {
    expect(() => splitEqually(100, 0)).toThrow(RangeError);
    expect(() => splitEqually(100, 1.5)).toThrow(RangeError);
  });
});
