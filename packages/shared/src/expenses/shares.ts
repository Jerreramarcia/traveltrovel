import { DomainError } from "../domain-error.js";
import { splitEqually } from "../money.js";
import type { ExpenseShare, SplitInput } from "./types.js";

/** Partes originales `{ participantId, amountMinor }` en el orden de `order`. */
function originalShares(
  split: SplitInput,
  order: string[],
  totalMinor: number,
): { participantId: string; amountMinor: number }[] {
  const requested =
    split.mode === "equal"
      ? split.participants.map((participantId) => ({ participantId, amountMinor: 0 }))
      : split.shares;
  if (requested.length === 0) {
    throw new DomainError("INVALID_REQUEST", "El reparto necesita al menos una persona", 400);
  }
  for (const { amountMinor } of requested) {
    if (!Number.isSafeInteger(amountMinor) || amountMinor < 0) {
      throw new DomainError("INVALID_REQUEST", "Una parte no es un importe válido", 400);
    }
  }
  const seen = new Set<string>();
  for (const { participantId } of requested) {
    if (seen.has(participantId)) {
      throw new DomainError("INVALID_REQUEST", "Una persona sale dos veces en el reparto", 400);
    }
    if (!order.includes(participantId)) {
      throw new DomainError(
        "PARTICIPANT_NOT_ACTIVE",
        "Una persona del reparto no es del viaje",
        422,
      );
    }
    seen.add(participantId);
  }
  const ordered = order.filter((participantId) => seen.has(participantId));

  if (split.mode === "equal") {
    const amounts = splitEqually(totalMinor, ordered.length);
    return ordered.map((participantId, index) => ({
      participantId,
      amountMinor: amounts[index] ?? 0,
    }));
  }
  const byId = new Map(split.shares.map((share) => [share.participantId, share.amountMinor]));
  const shares = ordered.map((participantId) => ({
    participantId,
    amountMinor: byId.get(participantId) ?? 0,
  }));
  const sum = shares.reduce((acc, share) => acc + share.amountMinor, 0);
  if (sum !== totalMinor) {
    throw new DomainError("SPLIT_MISMATCH", "Las partes no suman el total del gasto", 422, {
      expectedMinor: totalMinor,
      sumMinor: sum,
    });
  }
  return shares;
}

/**
 * Reparto de un gasto. Las partes originales son las dadas (`exact`) o `splitEqually` (`equal`),
 * en el orden de `order`. Las convertidas salen de `convertedMinor` en proporción a las
 * originales: el suelo de cada una y los céntimos que faltan de uno en uno a quien más perdió al
 * redondear (en un empate, a la primera posición; una parte de 0 nunca recibe). `position` es
 * el índice en ese orden.
 */
export function buildShares(input: {
  totalMinor: number;
  convertedMinor: number;
  split: SplitInput;
  order: string[];
}): ExpenseShare[] {
  const { totalMinor, convertedMinor, split, order } = input;
  if (!Number.isSafeInteger(totalMinor) || totalMinor <= 0) {
    throw new RangeError("totalMinor must be a positive safe integer");
  }
  if (!Number.isSafeInteger(convertedMinor) || convertedMinor < 0) {
    throw new RangeError("convertedMinor must be a non-negative safe integer");
  }
  const originals = originalShares(split, order, totalMinor);
  const numerators = originals.map(
    ({ amountMinor }) => BigInt(convertedMinor) * BigInt(amountMinor),
  );
  const converted = numerators.map((numerator) => Number(numerator / BigInt(totalMinor)));
  // Los céntimos que faltan van a quien más perdió al redondear hacia abajo; en un empate, a la
  // primera posición. Una parte de 0 tiene resto 0: nunca recibe.
  const remainders = numerators.map((numerator, index) => ({
    index,
    remainder: numerator % BigInt(totalMinor),
  }));
  remainders.sort((a, b) =>
    a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1,
  );
  const missing = convertedMinor - converted.reduce((acc, value) => acc + value, 0);
  for (const { index } of remainders.slice(0, missing)) {
    converted[index] = (converted[index] ?? 0) + 1;
  }
  return originals.map(({ participantId, amountMinor }, position) => ({
    participantId,
    position,
    amountMinor,
    convertedMinor: converted[position] ?? 0,
  }));
}
