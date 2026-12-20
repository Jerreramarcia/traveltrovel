import { StopFieldsSchema } from "@app/contracts/schemas";
import { MINOR_UNITS, type Currency, type Money } from "@app/shared";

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
  return Number.isSafeInteger(minor) ? minor : null;
}

const FIELD_OF = {
  startTime: "startTime",
  durationMinutes: "duration",
  estimatedCost: "cost",
  notes: "notes",
} as const;

/**
 * Pasa los campos de texto a lo que espera la API (vacío = null) y los valida con el esquema del
 * contrato (`StopFieldsSchema`), así las reglas del formulario no se separan de las de la API.
 */
export function parseStopFields(input: StopFieldsInput): ParsedStopFields {
  const startTime = input.startTime.trim();
  const duration = input.duration.trim();
  const cost = input.cost.trim();
  const notes = input.notes.trim();

  const amountMinor = cost === "" ? null : parseCost(cost, input.currency);
  const candidate = {
    startTime: startTime === "" ? null : startTime,
    durationMinutes: duration === "" ? null : /^\d+$/.test(duration) ? Number(duration) : NaN,
    estimatedCost:
      cost === "" ? null : { amountMinor: amountMinor ?? Number.NaN, currency: input.currency },
    notes: notes === "" ? null : notes,
  };
  const checked = StopFieldsSchema.safeParse(candidate);
  if (!checked.success) {
    const errors: Partial<Record<StopFieldName, true>> = {};
    for (const issue of checked.error.issues) {
      const key = issue.path[0] as keyof typeof FIELD_OF;
      errors[FIELD_OF[key]] = true;
    }
    return { ok: false, errors };
  }
  return { ok: true, value: checked.data };
}
