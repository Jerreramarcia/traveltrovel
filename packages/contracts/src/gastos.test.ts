import { describe, expect, it } from "vitest";
import { ERROR_CODES } from "./errors.js";
import { InvitableRoleSchema } from "./grupo.js";
import { SignedMoneySchema } from "./schemas.js";
import {
  BalancesSchema,
  ExpenseInputSchema,
  ExpensesSummarySchema,
  ReceiptInputSchema,
  createExpenseRoute,
  remindDebtRoute,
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
      "RECEIPT_UNAVAILABLE",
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
    expect(Object.keys(readReceiptRoute.responses)).toContain("503");
  });
});

describe("saldos con signo (Ruling 18)", () => {
  const person = {
    participantId: id,
    name: "Ana",
    kind: "member",
    active: true,
    balance: { amountMinor: -1090, currency: "EUR" },
  };
  const balances = {
    currency: "EUR",
    total: { amountMinor: 1090, currency: "EUR" },
    myShare: { amountMinor: 545, currency: "EUR" },
    people: [person],
    transfers: [],
    settlements: [],
  };

  it("BalancesSchema accepts a negative balance", () => {
    expect(BalancesSchema.safeParse(balances).success).toBe(true);
  });

  it("ExpensesSummarySchema accepts a negative myBalance", () => {
    const summary = {
      currency: "EUR",
      total: { amountMinor: 0, currency: "EUR" },
      today: { amountMinor: 0, currency: "EUR" },
      byCategory: [],
      myBalance: { amountMinor: -5, currency: "EUR" },
      recent: [],
    };
    expect(ExpensesSummarySchema.safeParse(summary).success).toBe(true);
  });

  it("SignedMoneySchema keeps integers and the currency check", () => {
    expect(SignedMoneySchema.safeParse({ amountMinor: -1.5, currency: "EUR" }).success).toBe(false);
    expect(SignedMoneySchema.safeParse({ amountMinor: -1, currency: "XXX" }).success).toBe(false);
  });
});

describe("remind", () => {
  it("documents NO_PENDING_DEBT with a 409", () => {
    expect(ERROR_CODES).toContain("NO_PENDING_DEBT");
    expect(remindDebtRoute.responses[409]).toBeDefined();
  });
});

describe("importes grandes (Ruling 22)", () => {
  it("accepts an IDR expense of 50.000.000 (5 x 10^9 minor units) and rejects 10^12 + 1", () => {
    const idr = { ...base, amount: { amountMinor: 5_000_000_000, currency: "IDR" } };
    expect(ExpenseInputSchema.safeParse(idr).success).toBe(true);
    const max = { ...base, amount: { amountMinor: 1_000_000_000_000, currency: "IDR" } };
    expect(ExpenseInputSchema.safeParse(max).success).toBe(true);
    const over = { ...base, amount: { amountMinor: 1_000_000_000_001, currency: "IDR" } };
    expect(ExpenseInputSchema.safeParse(over).success).toBe(false);
  });

  it("aggregates and balances go up to the safe integer, in both signs", () => {
    const big = Number.MAX_SAFE_INTEGER;
    const summary = {
      currency: "EUR",
      total: { amountMinor: 5_000_000_000_000, currency: "EUR" },
      today: { amountMinor: big, currency: "EUR" },
      byCategory: [
        { category: "food", total: { amountMinor: 5_000_000_000_000, currency: "EUR" } },
      ],
      myBalance: { amountMinor: -big, currency: "EUR" },
      recent: [],
    };
    expect(ExpensesSummarySchema.safeParse(summary).success).toBe(true);
    expect(SignedMoneySchema.safeParse({ amountMinor: big + 1, currency: "EUR" }).success).toBe(
      false,
    );
  });
});

import {
  ExpenseUpdateInputSchema,
  TripRatesSchema,
  deleteExpenseRoute,
  updateExpenseRoute,
  deleteSettlementRoute,
  createSettlementRoute,
  SettlementInputSchema,
  ExpenseSchema,
} from "./gastos.js";

describe("fase 5 gastos", () => {
  it("update input needs no baseVersion, rejects id and baseVersion 0", () => {
    expect(ExpenseUpdateInputSchema.safeParse(base).success).toBe(true);
    expect(ExpenseUpdateInputSchema.safeParse({ ...base, baseVersion: 2 }).success).toBe(true);
    expect(ExpenseUpdateInputSchema.safeParse({ ...base, baseVersion: 0 }).success).toBe(false);
    expect("id" in ExpenseUpdateInputSchema.shape).toBe(false);
    expect(ExpenseInputSchema.safeParse({ ...base, id }).success).toBe(true);
  });
  it("expense has version", () => {
    expect(ExpenseSchema.shape.version).toBeDefined();
  });
  it("TripRates rejects unknown currency", () => {
    const ok = { currency: "EUR", date: "2026-12-23", rates: { USD: "0.9" } };
    expect(TripRatesSchema.safeParse(ok).success).toBe(true);
    const bad = { currency: "EUR", date: "2026-12-23", rates: { XXX: "1" } };
    expect(TripRatesSchema.safeParse(bad).success).toBe(false);
  });
  it("settlement input takes id and recordedAt", () => {
    const s = {
      from: id,
      to: id,
      amountMinor: 5,
      method: "cash",
      id,
      recordedAt: "2026-12-23T10:00:00.000Z",
    };
    expect(SettlementInputSchema.safeParse(s).success).toBe(true);
  });
  it("documents conflicts", () => {
    expect(Object.keys(updateExpenseRoute.responses)).toEqual(
      expect.arrayContaining(["409", "410"]),
    );
    expect(Object.keys(deleteExpenseRoute.responses)).toEqual(
      expect.arrayContaining(["409", "410"]),
    );
    expect(Object.keys(createExpenseRoute.responses)).toEqual(expect.arrayContaining(["409"]));
    expect(Object.keys(createSettlementRoute.responses)).toEqual(expect.arrayContaining(["409"]));
    expect(Object.keys(deleteSettlementRoute.responses)).toEqual(
      expect.arrayContaining(["204", "404"]),
    );
  });
  it("new error codes", () => {
    for (const c of [
      "ID_CONFLICT",
      "EXPENSE_CHANGED",
      "EXPENSE_DELETED",
      "FILE_TOO_LARGE",
      "UNSUPPORTED_FILE_TYPE",
      "TOO_MANY_FILES",
      "TOO_MANY_PHOTOS",
      "PHOTO_HAS_METADATA",
    ])
      expect(ERROR_CODES).toContain(c);
  });
});
