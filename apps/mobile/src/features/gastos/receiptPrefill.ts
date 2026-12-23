import { CURRENCIES, type Currency } from "@app/shared";
import type { ReceiptReading } from "./api";

// Lo leído de un ticket viaja a «Añadir gasto» en los parámetros de la ruta (texto).

export type PrefillParams = {
  amountMinor?: string | undefined;
  currency?: string | undefined;
  merchant?: string | undefined;
  date?: string | undefined;
};

/** Los parámetros de ruta de una lectura; lo que no se leyó no se incluye. */
export function prefillToParams(reading: ReceiptReading): Record<string, string> {
  return {
    ...(reading.amount === null
      ? {}
      : { amountMinor: String(reading.amount.amountMinor), currency: reading.amount.currency }),
    ...(reading.merchant === null ? {} : { merchant: reading.merchant }),
    ...(reading.date === null ? {} : { date: reading.date }),
  };
}

const isCurrency = (value: string): value is Currency =>
  (CURRENCIES as readonly string[]).includes(value);

/** La lectura de los parámetros de ruta; `undefined` si no hay nada que precargar. */
export function prefillFromParams(params: PrefillParams): ReceiptReading | undefined {
  const minor =
    params.amountMinor !== undefined && /^\d{1,15}$/.test(params.amountMinor)
      ? Number(params.amountMinor)
      : 0;
  const amount =
    minor > 0 && params.currency !== undefined && isCurrency(params.currency)
      ? { amountMinor: minor, currency: params.currency }
      : null;
  const merchant = params.merchant === undefined || params.merchant === "" ? null : params.merchant;
  const date =
    params.date !== undefined && /^\d{4}-\d{2}-\d{2}/.test(params.date) ? params.date : null;
  return amount === null && merchant === null && date === null
    ? undefined
    : { amount, merchant, date };
}
