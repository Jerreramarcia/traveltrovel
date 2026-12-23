import * as Sharing from "expo-sharing";
import { downloadWithSession, fileCache } from "../sinconexion";
import type { BookingFile } from "./api";

/**
 * Abre un fichero de la reserva con el visor del sistema: el guardado en el móvil de la cuenta o,
 * si no está, lo baja (con la sesión) y lo guarda antes. `false` si no se pudo.
 */
export async function openBookingFile(
  profileId: string,
  source: { key: string; uri: string },
  file: BookingFile,
): Promise<boolean> {
  try {
    const local = await fileCache.get(
      profileId,
      source.key,
      downloadWithSession(profileId, source.uri),
    );
    if (local === null || !(await Sharing.isAvailableAsync())) return false;
    await Sharing.shareAsync(local, { mimeType: file.contentType });
    return true;
  } catch {
    return false;
  }
}
