import { describe, expect, it } from "vitest";
import { ERROR_CODES } from "./errors.js";
import { InvitableRoleSchema } from "./grupo.js";
import {
  ExpenseInputSchema,
  ReceiptInputSchema,
  createExpenseRoute,
  readReceiptRoute,
} from "./gastos.js";

const id = "3f1c2a52-6f0e-4d7c-9a56-2a3b4c5d6e7f";
const base = {
  description: "Cena",
  category: "food",
  amount: { amountMinor: 1090, currency: "EUR" },
  spentAt: "2026-12-23T20:00:00.000Z",
  paidBy: id,
  stopId: null,
  split: { mode: "equal", participants: [id] },
} as const;

describe("ExpenseInputSchema", () => {
  it("accepts a valid equal split and an exact split", () => {
    expect(ExpenseInputSchema.safeParse(base).success).toBe(true);
    const exact = {
      ...base,
      split: { mode: "exact", shares: [{ participantId: id, amountMinor: 1090 }] },
    };
    expect(ExpenseInputSchema.safeParse(exact).success).toBe(true);
  });

  it("rejects an empty participants list", () => {
    const input = { ...base, split: { mode: "equal", participants: [] } };
    expect(ExpenseInputSchema.safeParse(input).success).toBe(false);
  });

  it("rejects amounts that are not above zero", () => {
    const input = { ...base, amount: { amountMinor: 0, currency: "EUR" } };
    expect(ExpenseInputSchema.safeParse(input).success).toBe(false);
  });

  it("rejects an 81-char description and accepts 80", () => {
    expect(ExpenseInputSchema.safeParse({ ...base, description: "a".repeat(81) }).success).toBe(
      false,
    );
    expect(ExpenseInputSchema.safeParse({ ...base, description: "a".repeat(80) }).success).toBe(
      true,
    );
  });
});

describe("ReceiptInputSchema", () => {
  it("rejects 2,000,001 chars and accepts 2,000,000", () => {
    const ok = { imageBase64: "A".repeat(2_000_000), mimeType: "image/jpeg" };
    expect(ReceiptInputSchema.safeParse(ok).success).toBe(true);
    expect(
      ReceiptInputSchema.safeParse({ ...ok, imageBase64: "A".repeat(2_000_001) }).success,
    ).toBe(false);
  });
});

describe("grupo and errors additions", () => {
  it("InvitableRoleSchema accepts spender", () => {
    expect(InvitableRoleSchema.safeParse("spender").success).toBe(true);
  });

  it("lists the new error codes", () => {
    for (const code of [
      "SPLIT_MISMATCH",
      "PARTICIPANT_NOT_ACTIVE",
      "RATES_UNAVAILABLE",
      "TRIP_CURRENCY_LOCKED",
      "REMINDER_TOO_SOON",
      "RECEIPT_LIMIT",
      "RECEIPT_UNREADABLE",
      "GUEST_ALREADY_CLAIMED",
    ]) {
      expect(ERROR_CODES).toContain(code);
    }
  });
});

describe("routes", () => {
  it("define the paths the API and the app share", () => {
    expect(createExpenseRoute.path).toBe("/v1/viajes/{tripId}/gastos");
    expect(readReceiptRoute.path).toBe("/v1/viajes/{tripId}/tickets");
  });
});
