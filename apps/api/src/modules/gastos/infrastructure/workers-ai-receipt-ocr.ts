import { DomainError } from "@app/shared";
import { z } from "zod";
import type { Logger } from "../../../platform/observability.js";
import type { RawReceiptReading, ReceiptOcr } from "../application/receipt-ocr.js";

/** Lo único que se usa del binding `AI` de Workers: `run(modelo, entradas)`. */
export type AiBinding = { run(model: string, inputs: Record<string, unknown>): Promise<unknown> };

export type WorkersAiReceiptOcrOptions = {
  /** `undefined` si el entorno no declara el binding: cada lectura da 503. */
  ai: AiBinding | undefined;
  /** `RECEIPT_MODEL`, fijado por la prueba de la tarea 3. */
  model: string;
  timeoutMs: number;
  /** Solo recibe el nombre del error del proveedor, nunca la imagen ni su mensaje. */
  logger?: Pick<Logger, "error">;
};

/**
 * El texto con el que se pidió el JSON. La prueba de la tarea 3 no dejó su texto exacto en el
 * repo: este es equivalente (mismos cuatro campos).
 */
export const RECEIPT_PROMPT = [
  "You read purchase receipts. Look at the image and answer ONLY with a JSON object, no other text:",
  '{"total": string|null, "currency": string|null, "merchant": string|null, "date": string|null}.',
  "total: the final amount paid, as a plain number: a dot as the decimal separator and no thousands",
  "separators (1234.5, never 1.234,50). No decimals at all for JPY, KRW and ISK (1800, not 1800.00).",
  "currency: the ISO 4217 code of the currency (EUR, USD, JPY...).",
  "merchant: the name of the shop or restaurant.",
  "date: the purchase date as YYYY-MM-DD.",
  "Use null for anything you cannot read. Never guess.",
].join("\n");

const totalValue = z
  .union([z.string(), z.number()])
  .nullish()
  .catch(null)
  .transform((value) => value ?? null);

const text = z
  .union([z.string(), z.number()])
  .transform(String)
  .nullish()
  .catch(null)
  .transform((value) => value ?? null);

/** Tolera campos que faltan o de otro tipo: cada uno vale `null` si no sirve. */
const ReadingSchema = z.object({
  total: totalValue,
  currency: text,
  merchant: text,
  date: text,
});

const EMPTY: RawReceiptReading = { total: null, currency: null, merchant: null, date: null };

function unavailable(): DomainError {
  return new DomainError("RECEIPT_UNAVAILABLE", "No se puede leer el ticket ahora.", 503);
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/** El objeto de la respuesta: ya viene como objeto, o dentro de un texto (con o sin ```json). */
function answerObject(result: unknown): unknown {
  const response =
    typeof result === "object" && result !== null && "response" in result
      ? result.response
      : result;
  if (typeof response !== "string") return response;
  const start = response.indexOf("{");
  const end = response.lastIndexOf("}");
  if (start < 0 || end < start) return null;
  try {
    return JSON.parse(response.slice(start, end + 1));
  } catch {
    return null;
  }
}

/** Lee tickets con Workers AI. Un fallo o un tiempo agotado es `503 RECEIPT_UNAVAILABLE`. */
export class WorkersAiReceiptOcr implements ReceiptOcr {
  constructor(private readonly options: WorkersAiReceiptOcrOptions) {}

  async read(image: { bytes: Uint8Array; mimeType: string }): Promise<RawReceiptReading> {
    const { ai, model, timeoutMs, logger } = this.options;
    if (!ai) throw unavailable();

    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error("timeout"));
      }, timeoutMs);
    });
    let result: unknown;
    try {
      result = await Promise.race([
        ai.run(model, {
          messages: [
            {
              role: "user",
              content: [
                { type: "text", text: RECEIPT_PROMPT },
                {
                  type: "image_url",
                  image_url: { url: `data:${image.mimeType};base64,${toBase64(image.bytes)}` },
                },
              ],
            },
          ],
          max_tokens: 300,
          temperature: 0,
        }),
        timeout,
      ]);
    } catch (error) {
      // Solo el nombre: el mensaje del proveedor podría llevar parte de la petición.
      logger?.error("receipt reader failed", {
        name: error instanceof Error ? error.name : typeof error,
      });
      throw unavailable();
    } finally {
      clearTimeout(timer);
    }

    const parsed = ReadingSchema.safeParse(answerObject(result));
    return parsed.success ? parsed.data : { ...EMPTY };
  }
}
