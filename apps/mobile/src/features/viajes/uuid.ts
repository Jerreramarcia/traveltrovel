/**
 * UUID v7 (RFC 9562) para el `id` que manda el cliente al crear un viaje: si el envío se repite,
 * la API reconoce el mismo viaje y no lo duplica. Mismo formato que el de la API.
 */
export function uuidv7(now: number = Date.now()): string {
  const bytes = new Uint8Array(16);
  // `crypto` existe en Hermes recientes; si no, el azar de `Math` basta (no es un secreto).
  const webCrypto = (
    globalThis as { crypto?: { getRandomValues?: (array: Uint8Array) => unknown } }
  ).crypto;
  if (typeof webCrypto?.getRandomValues === "function") {
    webCrypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  // Los 6 primeros bytes son el instante, en big endian.
  let ms = Math.floor(now);
  for (let i = 5; i >= 0; i--) {
    bytes[i] = ms % 256;
    ms = Math.floor(ms / 256);
  }
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x70; // versión 7
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80; // variante RFC 9562
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
