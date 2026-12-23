import { DomainError } from "@app/shared";
import { describe, expect, it } from "vitest";
import { setupGastos, TRIP_ID } from "../testing/use-case-setup.js";
import { getTripRates } from "./trip-rates.js";

const code = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (error) {
    if (error instanceof DomainError) return `${String(error.status)} ${error.code}`;
    throw error;
  }
  return "ok";
};

describe("getTripRates", () => {
  it("crosses today's rates to the trip currency, 12 decimals, for any member (a viewer too)", async () => {
    const ctx = setupGastos();
    const viewer = ctx.participants.add(TRIP_ID, "Vera", "viewer");
    const rates = await getTripRates(ctx.deps, viewer.profileId as string, TRIP_ID);
    // Hoy en UTC: «latest» para el proveedor.
    expect(ctx.rates.requested).toEqual(["2026-12-20"]);
    expect(rates.currency).toBe("EUR");
    expect(rates.date).toBe("2026-12-20");
    expect(rates.rates.JPY).toBe("0.006152710269");
    expect(rates.rates.USD).toBe("0.909090909091");
    expect(rates.rates.EUR).toBe("1.000000000000");
  });

  it("in a trip in JPY, the euro is worth 162.53", async () => {
    const ctx = setupGastos({ currency: "JPY" });
    const rates = await getTripRates(ctx.deps, ctx.ana.profileId as string, TRIP_ID);
    expect(rates.currency).toBe("JPY");
    expect(rates.rates.EUR).toBe("162.530000000000");
  });

  it("leaves out the currencies the provider did not publish and uses its date", async () => {
    const ctx = setupGastos();
    const deps = {
      ...ctx.deps,
      rates: {
        eurRatesOn: () =>
          Promise.resolve({ rates: { EUR: "1", JPY: "162.53" }, publishedDate: "2026-12-18" }),
      },
    };
    const rates = await getTripRates(deps, ctx.ana.profileId as string, TRIP_ID);
    expect(rates.date).toBe("2026-12-18");
    expect(Object.keys(rates.rates).sort()).toEqual(["EUR", "JPY"]);
  });

  it("503 RATES_UNAVAILABLE without rates; 404 for an outsider", async () => {
    const ctx = setupGastos();
    expect(
      await code(getTripRates(ctx.deps, "99999999-0000-4000-8000-000000000000", TRIP_ID)),
    ).toBe("404 NOT_FOUND");
    ctx.rates.failWith503();
    expect(await code(getTripRates(ctx.deps, ctx.ana.profileId as string, TRIP_ID))).toBe(
      "503 RATES_UNAVAILABLE",
    );
  });
});
