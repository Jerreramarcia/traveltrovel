import { describe, expect, it } from "vitest";
import { convert, crossRate } from "./rates.js";

describe("crossRate", () => {
  it("JPY a EUR: 1 / 162.53 con 12 decimales, mitad hacia arriba", () => {
    // A mano: 1 / 162,53 con 12 decimales es 10^12 / 162,53 = 10^14 / 16253 en enteros.
    const quotient = 10n ** 14n / 16253n;
    const remainder = 10n ** 14n % 16253n;
    const roundedUp = quotient + (2n * remainder >= 16253n ? 1n : 0n);
    expect(roundedUp).toBe(6152710269n);
    expect(String(roundedUp).padStart(12, "0")).toBe("006152710269");

    const eurRates = { EUR: "1", JPY: "162.53", USD: "1.0412" };
    expect(crossRate(eurRates, "JPY", "EUR")).toBe("0.006152710269");
  });

  it("EUR a JPY: el tipo del euro es 1, así que sale el de JPY con 12 decimales", () => {
    const eurRates = { EUR: "1", JPY: "162.53", USD: "1.0412" };
    expect(crossRate(eurRates, "EUR", "JPY")).toBe("162.530000000000");
  });

  it("tipo cruzado USD a JPY: rate[JPY] / rate[USD], exacto", () => {
    const eurRates = { EUR: "1", JPY: "162.53", USD: "1.0412" };
    // 162.53 / 1.0412 = 156.098732232039,6...: el resto pasa de la mitad y sube.
    expect(crossRate(eurRates, "USD", "JPY")).toBe("156.098732232040");
  });

  it("redondea mitad hacia arriba en el decimal 12", () => {
    // 1 / 3 acaba en ...333 (abajo); 1 / 1,5 = 2 / 3 acaba en ...667 (arriba).
    const eurRates = { EUR: "1", USD: "3", GBP: "1.5", CAD: "16384" };
    expect(crossRate(eurRates, "USD", "EUR")).toBe("0.333333333333");
    expect(crossRate(eurRates, "USD", "GBP")).toBe("0.500000000000");
    // 1 / 16384 = 0.00006103515625 exacto en 14 decimales: el decimal 13 es 2 → abajo.
    expect(crossRate(eurRates, "CAD", "EUR")).toBe("0.000061035156");
    // 1 / 1,5 = 0,666666666666(6...): el decimal 13 es 6, sube.
    expect(crossRate({ EUR: "1", USD: "1.5" }, "USD", "EUR")).toBe("0.666666666667");
  });

  it("mitad exacta en el decimal 13 sube", () => {
    // 1 / 2^13 = 0.0001220703125 (13 decimales, el último es 5).
    const eurRates = { EUR: "1", USD: "8192" };
    expect(crossRate(eurRates, "USD", "EUR")).toBe("0.000122070313");
  });

  it("falta el tipo de una divisa: RATES_UNAVAILABLE", () => {
    expect(() => crossRate({ EUR: "1" }, "JPY", "EUR")).toThrow(
      expect.objectContaining({ code: "RATES_UNAVAILABLE" }),
    );
  });
});

describe("convert", () => {
  it("5.000 JPY a EUR con 0,006152741000 da 3076 céntimos (30,76 €)", () => {
    expect(convert(5000, "JPY", "EUR", "0.006152741000")).toBe(3076);
  });

  it("10,00 EUR a JPY con 162,530000000000 da 1625 yenes", () => {
    expect(convert(1000, "EUR", "JPY", "162.530000000000")).toBe(1625);
  });

  it("misma divisa con tipo 1 no cambia el importe", () => {
    expect(convert(1234, "EUR", "EUR", "1.000000000000")).toBe(1234);
  });

  it("redondea mitad hacia arriba al final", () => {
    // 1 céntimo de USD × 0,5 = 0,5 céntimos de EUR → 1; × 0,49 → 0.
    expect(convert(1, "USD", "EUR", "0.500000000000")).toBe(1);
    expect(convert(1, "USD", "EUR", "0.490000000000")).toBe(0);
  });

  it("no pierde precisión con importes grandes", () => {
    // 100.000.000 céntimos × 1,234567890123 = 123456789.0123 → 123456789.
    expect(convert(100_000_000, "EUR", "USD", "1.234567890123")).toBe(123456789);
  });
});
