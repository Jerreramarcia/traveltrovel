/** Lo que el lector saca de un ticket, tal cual lo escribe el proveedor: sin normalizar. */
export type RawReceiptReading = {
  /** Texto tal cual, o un número JSON si el proveedor lo devolvió así: ahí no hay separadores que adivinar. */
  total: string | number | null;
  currency: string | null;
  merchant: string | null;
  date: string | null;
};

export interface ReceiptOcr {
  /**
   * Lee un ticket. Una imagen que no se entiende da campos a `null`, no un error. Si el
   * proveedor falla o no responde a tiempo, lanza `DomainError("RECEIPT_UNAVAILABLE", …, 503)`.
   * Nunca escribe la imagen en ningún log.
   */
  read(image: { bytes: Uint8Array; mimeType: string }): Promise<RawReceiptReading>;
}
