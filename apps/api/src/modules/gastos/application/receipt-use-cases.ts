import { MAX_INPUT_MINOR, type ReceiptInput, type ReceiptReading } from "@app/contracts";
import { CURRENCIES, DomainError, MINOR_UNITS, parseAmount, type Currency } from "@app/shared";
import type { ExpenseRepository } from "./expense-repository.js";
import type { ReceiptOcr } from "./receipt-ocr.js";
import { loadAccess, type TripParticipants } from "./trip-participants.js";

export type ReceiptDeps = {
  repo: ExpenseRepository;
  participants: TripParticipants;
  ocr: ReceiptOcr;
  /** Lecturas por perfil y día UTC (`RECEIPT_READS_PER_DAY`). */
  dailyLimit: number;
  now(): Date;
};

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
const MAX_MERCHANT_LENGTH = 120;

/** `null` si no es base64 válido (alfabeto estándar, relleno correcto y sin espacios). */
function decodeBase64(text: string): Uint8Array | null {
  if (text.length % 4 !== 0 || !BASE64.test(text)) return null;
  try {
    const binary = atob(text);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

const isCurrency = (code: string): code is Currency =>
  (CURRENCIES as readonly string[]).includes(code);

/**
 * El total del lector a unidades menores, o `null` si no sirve. Un número JSON ya no tiene
 * separadores que adivinar. Un texto en una divisa sin decimales (JPY, KRW, ISK) puede traer
 * miles con coma o punto (`1,800`) y un `.00` sobrante: se limpian antes de `parseAmount`.
 */
function totalToMinor(total: string | number, code: Currency): number | null {
  if (typeof total === "number") {
    const minor = Math.round(total * 10 ** MINOR_UNITS[code]);
    return Number.isSafeInteger(minor) && minor > 0 && minor <= MAX_INPUT_MINOR ? minor : null;
  }
  const text =
    MINOR_UNITS[code] === 0
      ? total
          .trim()
          .replace(/[.,](?=\d{3}(?!\d))/g, "")
          .replace(/[.,]0+$/, "")
      : total;
  const minor = parseAmount(text, code);
  return minor !== null && minor <= MAX_INPUT_MINOR ? minor : null;
}

/** Solo un `YYYY-MM-DD` que existe en el calendario; cualquier otra cosa es `null`. */
function validDate(text: string | null): string | null {
  if (text === null) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text.trim());
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  const real =
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return real ? text.trim() : null;
}

function normalizedMerchant(text: string | null): string | null {
  const merchant = text?.trim().slice(0, MAX_MERCHANT_LENGTH).trim() ?? "";
  return merchant === "" ? null : merchant;
}

/**
 * Lee un ticket y devuelve lo que se pueda para rellenar «Añadir gasto»: nada se guarda.
 *
 * Orden: acceso, imagen válida, lectura reservada (atómica, para que dos peticiones a la vez no
 * pasen del límite) y llamada al proveedor. La cuota de Workers AI es de la cuenta (Ruling 6) y
 * un 503 no es una lectura hecha: si el proveedor falla, la lectura reservada se devuelve. Una
 * imagen que se lee pero no se entiende (422) sí cuenta, porque el proveedor la procesó.
 */
export async function readReceipt(
  deps: ReceiptDeps,
  profileId: string,
  tripId: string,
  input: ReceiptInput,
): Promise<ReceiptReading> {
  await loadAccess(deps.participants, profileId, tripId, "write");
  const bytes = decodeBase64(input.imageBase64);
  if (!bytes || bytes.length === 0) {
    throw new DomainError("INVALID_REQUEST", "La imagen no es válida", 400);
  }

  const day = deps.now().toISOString().slice(0, 10);
  if (!(await deps.repo.incrementReceiptReads(profileId, day, deps.dailyLimit))) {
    throw new DomainError("RECEIPT_LIMIT", "Has llegado al límite de lecturas de hoy", 429);
  }

  let raw;
  try {
    raw = await deps.ocr.read({ bytes, mimeType: input.mimeType });
  } catch (error) {
    // Si devolver la lectura también falla, manda el fallo del proveedor.
    await deps.repo.releaseReceiptRead(profileId, day).catch(() => {});
    throw error;
  }

  const code = raw.currency?.trim().toUpperCase() ?? "";
  const minor = raw.total !== null && isCurrency(code) ? totalToMinor(raw.total, code) : null;
  const reading: ReceiptReading = {
    amount: minor !== null && isCurrency(code) ? { amountMinor: minor, currency: code } : null,
    merchant: normalizedMerchant(raw.merchant),
    date: validDate(raw.date),
  };
  if (reading.amount === null && reading.merchant === null && reading.date === null) {
    throw new DomainError("RECEIPT_UNREADABLE", "No se ha podido leer el ticket", 422);
  }
  return reading;
}
