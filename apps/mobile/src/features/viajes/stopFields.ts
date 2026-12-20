import { MINOR_UNITS, type Currency, type Money } from "@app/shared";

const MAX_COST_MINOR = 100_000_000;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export type StopFieldsInput = {
  startTime: string;
  duration: string;
  /** Importe en unidades mayores («12,50»). */
  cost: string;
  currency: Currency;
  notes: string;
};

export type StopFieldName = "startTime" | "duration" | "cost" | "notes";

export type StopFieldsValue = {
  startTime: string | null;
  durationMinutes: number | null;
  estimatedCost: Money | null;
  notes: string | null;
};

export type ParsedStopFields =
  | { ok: true; value: StopFieldsValue }
  | { ok: false; errors: Partial<Record<StopFieldName, true>> };

/** Convierte «12,50» en unidades menores según la divisa; `null` si no es un importe válido. */
function parseCost(text: string, currency: Currency): number | null {
  const decimals = MINOR_UNITS[currency];
  const match = /^(\d+)(?:[.,](\d+))?$/.exec(text);
  if (match === null) return null;
  const [, whole = "", fraction = ""] = match;
  if (fraction.length > decimals) return null;
  const minor = Number(whole + fraction.padEnd(decimals, "0"));
  return Number.isSafeInteger(minor) && minor <= MAX_COST_MINOR ? minor : null;
}

/** Valida los campos de texto de una parada y los deja como los espera la API (vacío = null). */
export function parseStopFields(input: StopFieldsInput): ParsedStopFields {
  const errors: Partial<Record<StopFieldName, true>> = {};
  const startTime = input.startTime.trim();
  const duration = input.duration.trim();
  const cost = input.cost.trim();
  const notes = input.notes.trim();

  if (startTime !== "" && !TIME.test(startTime)) errors.startTime = true;
  const minutes = duration === "" ? null : /^\d+$/.test(duration) ? Number(duration) : NaN;
  if (minutes !== null && !(minutes >= 1 && minutes <= 1440)) errors.duration = true;
  const amountMinor = cost === "" ? null : parseCost(cost, input.currency);
  if (cost !== "" && amountMinor === null) errors.cost = true;
  if (notes.length > 1000) errors.notes = true;

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      startTime: startTime === "" ? null : startTime,
      durationMinutes: minutes,
      estimatedCost: amountMinor === null ? null : { amountMinor, currency: input.currency },
      notes: notes === "" ? null : notes,
    },
  };
}
