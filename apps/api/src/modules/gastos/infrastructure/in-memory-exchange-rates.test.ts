import { describe, expect, it } from "vitest";
import { CURRENCIES } from "@app/shared";
import { InMemoryExchangeRates } from "./in-memory-exchange-rates.js";

describe("InMemoryExchangeRates", () => {
  it("devuelve las 31 divisas, con EUR = 1, y apunta las fechas pedidas", async () => {
    const rates = new InMemoryExchangeRates();
    const result = await rates.eurRatesOn("2026-12-18");
    expect(Object.keys(result.rates).sort()).toEqual([...CURRENCIES].sort());
    expect(result.rates.EUR).toBe("1");
    expect(result.publishedDate).toBe("2026-12-18");
    expect(rates.requested).toEqual(["2026-12-18"]);
  });

  it("deja fijar tipos y fecha de publicación", async () => {
    const rates = new InMemoryExchangeRates({ JPY: "160" }, "2026-12-17");
    const result = await rates.eurRatesOn("2026-12-19");
    expect(result.rates.JPY).toBe("160");
    expect(result.publishedDate).toBe("2026-12-17");
  });

  it("falla con RATES_UNAVAILABLE si se le pide", async () => {
    const rates = new InMemoryExchangeRates();
    rates.failWith503();
    await expect(rates.eurRatesOn("2026-12-18")).rejects.toMatchObject({
      code: "RATES_UNAVAILABLE",
      status: 503,
    });
  });
});
