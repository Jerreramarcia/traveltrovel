import { DomainError } from "@app/shared";
import { describe, expect, it } from "vitest";
import { setupGastos, TRIP_ID } from "../testing/use-case-setup.js";
import { readReceipt, type ReceiptDeps } from "./receipt-use-cases.js";

const code = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (error) {
    if (error instanceof DomainError) return `${String(error.status)} ${error.code}`;
    throw error;
  }
  return "ok";
};

// "ticket" en base64: una imagen cualquiera, el lector es falso.
const IMAGE = { imageBase64: "dGlja2V0", mimeType: "image/jpeg" as const };

function setup(limit = 20) {
  const ctx = setupGastos();
  const { ocr } = ctx;
  ocr.reading = {
    total: "12,50",
    currency: "EUR",
    merchant: "  Café Central ",
    date: "2026-12-19",
  };
  const deps: ReceiptDeps = {
    repo: ctx.repo,
    participants: ctx.participants,
    ocr,
    dailyLimit: limit,
    now: () => ctx.deps.now(),
  };
  return { ...ctx, ocr, deps };
}

describe("readReceipt", () => {
  it("normalises what the reader returns and decodes the image", async () => {
    const ctx = setup();
    const reading = await readReceipt(ctx.deps, ctx.luis.profileId as string, TRIP_ID, IMAGE);
    expect(reading).toEqual({
      amount: { amountMinor: 1250, currency: "EUR" },
      merchant: "Café Central",
      date: "2026-12-19",
    });
    expect(ctx.ocr.calls).toHaveLength(1);
    expect(ctx.ocr.calls[0]?.mimeType).toBe("image/jpeg");
    expect(new TextDecoder().decode(ctx.ocr.calls[0]?.bytes)).toBe("ticket");
  });

  it("parses a total written with a thousands dot in a currency without decimals", async () => {
    const ctx = setup();
    ctx.ocr.reading = { total: "5.600", currency: "JPY", merchant: null, date: null };
    const reading = await readReceipt(ctx.deps, ctx.ana.profileId as string, TRIP_ID, IMAGE);
    expect(reading.amount).toEqual({ amountMinor: 5600, currency: "JPY" });
  });

  it("reads a total printed with a thousands separator in a currency without decimals", async () => {
    const ctx = setup();
    const cases: [string | number, "JPY" | "KRW" | "EUR", number][] = [
      ["1,800", "JPY", 1800],
      ["12,000", "KRW", 12000],
      ["1.800", "JPY", 1800],
      ["1,800.00", "JPY", 1800],
      ["1.234.567", "JPY", 1234567],
      [1234.5, "EUR", 123450],
      [1800, "JPY", 1800],
      ["1,80", "EUR", 180],
    ];
    for (const [total, currency, amountMinor] of cases) {
      ctx.ocr.reading = { total, currency, merchant: null, date: null };
      const reading = await readReceipt(ctx.deps, ctx.ana.profileId as string, TRIP_ID, IMAGE);
      expect(reading.amount, `${String(total)} ${currency}`).toEqual({ amountMinor, currency });
    }
  });

  it("gives amount null for a numeric total that is zero, negative, not finite or too big", async () => {
    const ctx = setup();
    for (const total of [0, -5, Number.NaN, Number.POSITIVE_INFINITY, 1e12]) {
      ctx.ocr.reading = { total, currency: "EUR", merchant: "Kiosko", date: null };
      const reading = await readReceipt(ctx.deps, ctx.ana.profileId as string, TRIP_ID, IMAGE);
      expect(reading.amount, String(total)).toBeNull();
    }
  });

  it("accepts the currency in lower case and with spaces", async () => {
    const ctx = setup();
    ctx.ocr.reading = { total: "3,10", currency: " usd ", merchant: null, date: null };
    const reading = await readReceipt(ctx.deps, ctx.ana.profileId as string, TRIP_ID, IMAGE);
    expect(reading.amount).toEqual({ amountMinor: 310, currency: "USD" });
  });

  it("gives amount null for a currency outside the list, keeping the rest", async () => {
    const ctx = setup();
    ctx.ocr.reading = { total: "100", currency: "XXX", merchant: "Kiosko", date: null };
    const reading = await readReceipt(ctx.deps, ctx.ana.profileId as string, TRIP_ID, IMAGE);
    expect(reading).toEqual({ amount: null, merchant: "Kiosko", date: null });
  });

  it("gives amount null when the total cannot be parsed", async () => {
    const ctx = setup();
    ctx.ocr.reading = { total: "abc", currency: "EUR", merchant: "Kiosko", date: null };
    const reading = await readReceipt(ctx.deps, ctx.ana.profileId as string, TRIP_ID, IMAGE);
    expect(reading.amount).toBeNull();
  });

  it("keeps only a valid YYYY-MM-DD date", async () => {
    const ctx = setup();
    for (const date of ["19/12/2026", "2026-13-01", "2026-02-30", "2026-12-19T10:00:00Z", ""]) {
      ctx.ocr.reading = { total: "1", currency: "EUR", merchant: null, date };
      const reading = await readReceipt(ctx.deps, ctx.ana.profileId as string, TRIP_ID, IMAGE);
      expect(reading.date).toBeNull();
    }
  });

  it("422 RECEIPT_UNREADABLE when nothing useful comes out, and the read still counts", async () => {
    const ctx = setup(1);
    ctx.ocr.reading = { total: null, currency: null, merchant: "  ", date: "nope" };
    const profile = ctx.ana.profileId as string;
    expect(await code(readReceipt(ctx.deps, profile, TRIP_ID, IMAGE))).toBe(
      "422 RECEIPT_UNREADABLE",
    );
    expect(await code(readReceipt(ctx.deps, profile, TRIP_ID, IMAGE))).toBe("429 RECEIPT_LIMIT");
  });

  it("allows 20 reads a day and answers 429 RECEIPT_LIMIT on the 21st, without calling the reader", async () => {
    const ctx = setup(20);
    const profile = ctx.ana.profileId as string;
    for (let i = 0; i < 20; i += 1) {
      expect(await code(readReceipt(ctx.deps, profile, TRIP_ID, IMAGE))).toBe("ok");
    }
    expect(await code(readReceipt(ctx.deps, profile, TRIP_ID, IMAGE))).toBe("429 RECEIPT_LIMIT");
    expect(ctx.ocr.calls).toHaveLength(20);
    // Otra persona tiene su propio contador, y al día siguiente se renueva.
    expect(await code(readReceipt(ctx.deps, ctx.luis.profileId as string, TRIP_ID, IMAGE))).toBe(
      "ok",
    );
    ctx.clock.now += 24 * 60 * 60 * 1000;
    expect(await code(readReceipt(ctx.deps, profile, TRIP_ID, IMAGE))).toBe("ok");
  });

  it("a viewer gets 403, an outsider 404, and neither counts nor reaches the reader", async () => {
    const ctx = setup(1);
    const vera = ctx.participants.add(TRIP_ID, "Vera", "viewer");
    expect(await code(readReceipt(ctx.deps, vera.profileId as string, TRIP_ID, IMAGE))).toBe(
      "403 FORBIDDEN",
    );
    expect(
      await code(readReceipt(ctx.deps, "10000000-0000-4000-8000-0000000000ff", TRIP_ID, IMAGE)),
    ).toBe("404 NOT_FOUND");
    expect(ctx.ocr.calls).toHaveLength(0);
    expect(await ctx.repo.incrementReceiptReads(vera.profileId as string, "2026-12-20", 1)).toBe(
      true,
    );
  });

  it("a spender can read tickets", async () => {
    const ctx = setup();
    const sol = ctx.participants.add(TRIP_ID, "Sol", "spender");
    expect(await code(readReceipt(ctx.deps, sol.profileId as string, TRIP_ID, IMAGE))).toBe("ok");
  });

  it("400 for a base64 that does not decode, without counting or calling the reader", async () => {
    const ctx = setup(1);
    const profile = ctx.ana.profileId as string;
    for (const imageBase64 of ["###", "abc", "dGlj a2V0"]) {
      expect(await code(readReceipt(ctx.deps, profile, TRIP_ID, { ...IMAGE, imageBase64 }))).toBe(
        "400 INVALID_REQUEST",
      );
    }
    expect(ctx.ocr.calls).toHaveLength(0);
    expect(await code(readReceipt(ctx.deps, profile, TRIP_ID, IMAGE))).toBe("ok");
  });

  it("503 RECEIPT_UNAVAILABLE when the provider fails, and the read is given back", async () => {
    const ctx = setup(1);
    const profile = ctx.ana.profileId as string;
    ctx.ocr.failWith503();
    for (let i = 0; i < 3; i += 1) {
      expect(await code(readReceipt(ctx.deps, profile, TRIP_ID, IMAGE))).toBe(
        "503 RECEIPT_UNAVAILABLE",
      );
    }
    // Con límite 1 y tres fallos, la lectura buena sigue disponible.
    ctx.ocr.recover();
    expect(await code(readReceipt(ctx.deps, profile, TRIP_ID, IMAGE))).toBe("ok");
    expect(await code(readReceipt(ctx.deps, profile, TRIP_ID, IMAGE))).toBe("429 RECEIPT_LIMIT");
  });

  it("an unexpected reader error also gives the read back and propagates", async () => {
    const ctx = setup(1);
    const profile = ctx.ana.profileId as string;
    ctx.ocr.failWith(new Error("boom"));
    await expect(readReceipt(ctx.deps, profile, TRIP_ID, IMAGE)).rejects.toThrow("boom");
    ctx.ocr.recover();
    expect(await code(readReceipt(ctx.deps, profile, TRIP_ID, IMAGE))).toBe("ok");
  });
});
