import { DomainError } from "@app/shared";
import type { RawReceiptReading, ReceiptOcr } from "../application/receipt-ocr.js";

/** Lector de tickets para tests: responde lo que se le diga, apunta las imágenes y falla a demanda. */
export class InMemoryReceiptOcr implements ReceiptOcr {
  readonly calls: { bytes: Uint8Array; mimeType: string }[] = [];
  private failure: Error | undefined;

  constructor(
    public reading: RawReceiptReading = { total: null, currency: null, merchant: null, date: null },
  ) {}

  /** El proveedor no responde: `503 RECEIPT_UNAVAILABLE`. */
  failWith503(): void {
    this.failure = new DomainError("RECEIPT_UNAVAILABLE", "No se puede leer el ticket ahora.", 503);
  }

  /** Un error cualquiera, como un fallo inesperado. */
  failWith(error: Error): void {
    this.failure = error;
  }

  recover(): void {
    this.failure = undefined;
  }

  read(image: { bytes: Uint8Array; mimeType: string }): Promise<RawReceiptReading> {
    this.calls.push(image);
    if (this.failure) return Promise.reject(this.failure);
    return Promise.resolve({ ...this.reading });
  }
}
