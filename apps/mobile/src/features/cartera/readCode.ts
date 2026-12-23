import { scanFromURLAsync } from "expo-camera";
import type { BookingCode, BookingCodeFormat } from "./api";

/** Tope del texto del código en el contrato. */
const CODE_MAX_LENGTH = 2000;

/** Tipo que da el lector (`qr` en Android, `org.iso.QRCode` en iOS…) al formato del contrato. */
function formatOf(type: string): BookingCodeFormat {
  const name = type.toLowerCase();
  if (name.includes("qr")) return "qr";
  if (name.includes("aztec")) return "aztec";
  if (name.includes("pdf417")) return "pdf417";
  return "other";
}

/**
 * Lee el código (QR, Aztec o PDF417) de una imagen del móvil. `null` si no hay ninguno o el
 * lector falla: la reserva se guarda igual, sin código. El texto nunca se registra.
 */
export async function readCodeFromImage(uri: string): Promise<BookingCode | null> {
  try {
    const [first] = await scanFromURLAsync(uri, ["qr", "aztec", "pdf417"]);
    // Más largo de lo que guarda la API: cortado no serviría.
    if (first === undefined || first.data === "" || first.data.length > CODE_MAX_LENGTH) {
      return null;
    }
    return { text: first.data, format: formatOf(first.type) };
  } catch {
    return null;
  }
}
