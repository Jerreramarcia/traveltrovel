import { Share } from "react-native";

/**
 * Abre el menú de compartir del sistema con el enlace de una invitación. Cerrar el menú sin
 * compartir no es un error; si el sistema falla, no se hace nada (el enlace se puede copiar).
 */
export async function shareInvitation(url: string): Promise<void> {
  try {
    await Share.share({ message: url });
  } catch {
    // Sin menú de compartir (web sin soporte, por ejemplo).
  }
}
