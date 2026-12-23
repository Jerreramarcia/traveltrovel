import { describe, expect, it } from "vitest";
import type { Currency } from "@app/shared";
import { computeBalances, suggestTransfers } from "./balances.js";
import type { Expense, Settlement } from "./expense.js";
import { convert, crossRate } from "./rates.js";
import { buildShares } from "./shares.js";

/** Elemento de una lista que sabemos no vacía: falla en vez de devolver undefined. */
function at<T>(items: readonly T[], index: number): T {
  const item = items[index];
  if (item === undefined) throw new Error(`no hay elemento ${String(index)}`);
  return item;
}

const NOW = new Date("2026-12-20T10:00:00.000Z");

function expense(paidBy: string, shares: Record<string, number>): Expense {
  const total = Object.values(shares).reduce((sum, value) => sum + value, 0);
  return {
    id: `e-${paidBy}-${String(total)}`,
    tripId: "t1",
    description: "x",
    category: "food",
    amount: { amountMinor: total, currency: "EUR" },
    converted: { amountMinor: total, currency: "EUR" },
    rate: null,
    rateDate: null,
    rateSource: "provider",
    spentAt: NOW,
    paidBy,
    stopId: null,
    splitMode: "exact",
    shares: Object.entries(shares).map(([participantId, amountMinor], position) => ({
      participantId,
      position,
      amountMinor,
      convertedMinor: amountMinor,
    })),
    createdBy: paidBy,
    updatedBy: null,
    createdAt: NOW,
    updatedAt: NOW,
  };
}

const settlement = (from: string, to: string, amountMinor: number): Settlement => ({
  id: `s-${from}-${to}-${String(amountMinor)}`,
  tripId: "t1",
  from,
  to,
  amount: { amountMinor, currency: "EUR" },
  method: "cash",
  createdBy: from,
  createdAt: NOW,
});

describe("computeBalances", () => {
  it("lo pagado menos lo que le toca", () => {
    const balances = computeBalances(
      [expense("c", { a: 913, b: 2644, c: 0 })],
      [],
      ["a", "b", "c"],
    );
    expect(Object.fromEntries(balances)).toEqual({ a: -913, b: -2644, c: 3557 });
  });

  it("tras un pago de 913 de a a c, a queda en 0", () => {
    const balances = computeBalances(
      [expense("c", { a: 913, b: 2644, c: 0 })],
      [settlement("a", "c", 913)],
      ["a", "b", "c"],
    );
    expect(balances.get("a")).toBe(0);
    expect(balances.get("c")).toBe(2644);
  });

  it("un pago mayor que la deuda invierte el saldo", () => {
    const balances = computeBalances(
      [expense("c", { a: 913, b: 2644, c: 0 })],
      [settlement("a", "c", 1000)],
      ["a", "b", "c"],
    );
    expect(balances.get("a")).toBe(87);
    expect(balances.get("c")).toBe(2557);
  });

  it("incluye a quien no está en `participants` pero aparece en un gasto", () => {
    const balances = computeBalances([expense("a", { a: 0, z: 500 })], [], ["a"]);
    expect(balances.get("z")).toBe(-500);
    expect([...balances.values()].reduce((sum, value) => sum + value, 0)).toBe(0);
  });

  it("sin gastos todos están a 0", () => {
    expect(Object.fromEntries(computeBalances([], [], ["a", "b"]))).toEqual({ a: 0, b: 0 });
  });
});

describe("suggestTransfers", () => {
  it("el que más debe paga al que más le deben, y se repite", () => {
    const balances = new Map([
      ["a", -913],
      ["b", -2644],
      ["c", 3557],
    ]);
    expect(suggestTransfers(balances)).toEqual([
      { from: "b", to: "c", amountMinor: 2644 },
      { from: "a", to: "c", amountMinor: 913 },
    ]);
  });

  it("en un empate va primero el participantId menor", () => {
    const balances = new Map([
      ["z", -500],
      ["y", -500],
      ["b", 500],
      ["a", 500],
    ]);
    expect(suggestTransfers(balances)).toEqual([
      { from: "y", to: "a", amountMinor: 500 },
      { from: "z", to: "b", amountMinor: 500 },
    ]);
  });

  it("deja a todos a 0 y no sugiere nada si ya están en paz", () => {
    expect(
      suggestTransfers(
        new Map([
          ["a", 0],
          ["b", 0],
        ]),
      ),
    ).toEqual([]);
  });
});

/** PRNG con semilla fija (mulberry32): mismos casos en cada ejecución. */
function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("propiedad: la suma de saldos es 0 y el orden de los gastos no importa", () => {
  const eurRates = { EUR: "1", JPY: "162.53", USD: "1.0412" } as Record<Currency, string>;
  const currencies: Currency[] = ["EUR", "JPY", "USD"];

  it("200 casos con semilla fija", () => {
    const random = seeded(20261223);
    const int = (min: number, max: number) => min + Math.floor(random() * (max - min + 1));

    for (let caseIndex = 0; caseIndex < 200; caseIndex += 1) {
      const people = Array.from({ length: int(2, 6) }, (_, index) => `p${String(index)}`);
      const expenses: Expense[] = Array.from({ length: int(1, 8) }, (_, index) => {
        const currency = at(currencies, int(0, 2));
        const total = int(1, currency === "JPY" ? 200_000 : 50_000);
        const rate = crossRate(eurRates, currency, "EUR");
        const converted = convert(total, currency, "EUR", rate);
        const chosen = people.filter(() => random() < 0.7);
        const participants = chosen.length > 0 ? chosen : [at(people, 0)];
        const shares = buildShares({
          totalMinor: total,
          convertedMinor: converted,
          split: { mode: "equal", participants },
          order: people,
        });
        return {
          ...expense(at(people, int(0, people.length - 1)), {}),
          id: `e${String(index)}`,
          amount: { amountMinor: total, currency },
          converted: { amountMinor: converted, currency: "EUR" },
          shares,
        };
      });
      const settlements = Array.from({ length: int(0, 3) }, () => {
        const from = at(people, int(0, people.length - 1));
        const to = at(people, (people.indexOf(from) + int(1, people.length - 1)) % people.length);
        return settlement(from, to, int(1, 20_000));
      });

      const balances = computeBalances(expenses, settlements, people);
      expect([...balances.values()].reduce((sum, value) => sum + value, 0)).toBe(0);

      const shuffled = [...expenses];
      for (let i = shuffled.length - 1; i > 0; i -= 1) {
        const j = int(0, i);
        [shuffled[i], shuffled[j]] = [at(shuffled, j), at(shuffled, i)];
      }
      const shuffledSettlements = [...settlements].reverse();
      expect(computeBalances(shuffled, shuffledSettlements, people)).toEqual(balances);
    }
  });
});
