import { describe, expect, it } from "vitest";
import { buildShares } from "./shares.js";

const ORDER = ["a", "b", "c", "d"];

describe("buildShares", () => {
  it("equal: 1000 entre 3 da [334, 333, 333] en el orden dado", () => {
    const shares = buildShares({
      totalMinor: 1000,
      convertedMinor: 1000,
      split: { mode: "equal", participants: ["c", "a", "b"] },
      order: ORDER,
    });
    expect(shares).toEqual([
      { participantId: "a", position: 0, amountMinor: 334, convertedMinor: 334 },
      { participantId: "b", position: 1, amountMinor: 333, convertedMinor: 333 },
      { participantId: "c", position: 2, amountMinor: 333, convertedMinor: 333 },
    ]);
  });

  it("equal: 5000 JPY convertidos a 3076 entre 3 da convertidas [1026, 1025, 1025]", () => {
    const shares = buildShares({
      totalMinor: 5000,
      convertedMinor: 3076,
      split: { mode: "equal", participants: ["a", "b", "c"] },
      order: ORDER,
    });
    expect(shares.map((share) => share.amountMinor)).toEqual([1667, 1667, 1666]);
    expect(shares.map((share) => share.convertedMinor)).toEqual([1026, 1025, 1025]);
    expect(shares.reduce((sum, share) => sum + share.convertedMinor, 0)).toBe(3076);
  });

  it("exact: usa las partes dadas, ordenadas como `order`", () => {
    const shares = buildShares({
      totalMinor: 1000,
      convertedMinor: 500,
      split: {
        mode: "exact",
        shares: [
          { participantId: "b", amountMinor: 700 },
          { participantId: "a", amountMinor: 300 },
        ],
      },
      order: ORDER,
    });
    expect(shares).toEqual([
      { participantId: "a", position: 0, amountMinor: 300, convertedMinor: 150 },
      { participantId: "b", position: 1, amountMinor: 700, convertedMinor: 350 },
    ]);
  });

  it("exact: una parte con 0 no recibe céntimos sobrantes", () => {
    const shares = buildShares({
      totalMinor: 3,
      convertedMinor: 2,
      split: {
        mode: "exact",
        shares: [
          { participantId: "a", amountMinor: 0 },
          { participantId: "b", amountMinor: 1 },
          { participantId: "c", amountMinor: 2 },
        ],
      },
      order: ORDER,
    });
    expect(shares.map((share) => share.convertedMinor)).toEqual([0, 1, 1]);
  });

  it("exact con partes que suman 999 de 1000 lanza SPLIT_MISMATCH (422)", () => {
    expect(() =>
      buildShares({
        totalMinor: 1000,
        convertedMinor: 1000,
        split: {
          mode: "exact",
          shares: [
            { participantId: "a", amountMinor: 500 },
            { participantId: "b", amountMinor: 499 },
          ],
        },
        order: ORDER,
      }),
    ).toThrow(expect.objectContaining({ code: "SPLIT_MISMATCH", status: 422 }));
  });

  it("un participante fuera de `order` o repetido lanza PARTICIPANT_NOT_ACTIVE / INVALID_REQUEST", () => {
    const input = { totalMinor: 100, convertedMinor: 100, order: ORDER };
    expect(() =>
      buildShares({ ...input, split: { mode: "equal", participants: ["a", "z"] } }),
    ).toThrow(expect.objectContaining({ code: "PARTICIPANT_NOT_ACTIVE", status: 422 }));
    expect(() =>
      buildShares({ ...input, split: { mode: "equal", participants: ["a", "a"] } }),
    ).toThrow(expect.objectContaining({ code: "INVALID_REQUEST", status: 400 }));
  });

  it("sin participantes: INVALID_REQUEST", () => {
    expect(() =>
      buildShares({
        totalMinor: 100,
        convertedMinor: 100,
        split: { mode: "equal", participants: [] },
        order: ORDER,
      }),
    ).toThrow(expect.objectContaining({ code: "INVALID_REQUEST", status: 400 }));
  });

  it("JPY: las partes originales no tienen céntimos (enteros)", () => {
    const shares = buildShares({
      totalMinor: 5600,
      convertedMinor: 3445,
      split: { mode: "equal", participants: ["a", "b", "c"] },
      order: ORDER,
    });
    expect(shares.map((share) => share.amountMinor)).toEqual([1867, 1867, 1866]);
    for (const share of shares) expect(Number.isInteger(share.convertedMinor)).toBe(true);
  });

  it("exact con partes negativas o no enteras lanza INVALID_REQUEST (400)", () => {
    const exact = (amounts: number[], total: number) => () =>
      buildShares({
        totalMinor: total,
        convertedMinor: 999,
        split: {
          mode: "exact",
          shares: amounts.map((amountMinor, index) => ({
            participantId: ORDER[index] ?? "z",
            amountMinor,
          })),
        },
        order: ORDER,
      });
    expect(exact([-1, -1, 1002], 1000)).toThrow(
      expect.objectContaining({ code: "INVALID_REQUEST", status: 400 }),
    );
    expect(exact([0.5, 999.5], 1000)).toThrow(
      expect.objectContaining({ code: "INVALID_REQUEST", status: 400 }),
    );
  });
});
