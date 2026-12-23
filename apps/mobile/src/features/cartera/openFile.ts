import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import type { BookingFile } from "./api";

/**
 * Descarga un fichero de la reserva (con la cabecera de la sesión) a la caché del móvil y lo abre
 * con el visor del sistema. `false` si no se pudo. La caché por cuenta lo sustituirá.
 */
export async function openBookingFile(
  source: { uri: string; headers: Record<string, string> },
  file: BookingFile,
): Promise<boolean> {
  try {
    const extension = file.contentType === "application/pdf" ? "pdf" : "jpg";
    const target = new File(Paths.cache, `reserva-${file.id}.${extension}`);
    const downloaded = await File.downloadFileAsync(source.uri, target, {
      headers: source.headers,
      idempotent: true,
    });
    if (!(await Sharing.isAvailableAsync())) return false;
    await Sharing.shareAsync(downloaded.uri, { mimeType: file.contentType });
    return true;
  } catch {
    return false;
  }
}
