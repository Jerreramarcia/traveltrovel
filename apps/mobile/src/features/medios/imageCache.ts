import { Image } from "expo-image";
import { addAccountDataCleaner } from "../sinconexion";

/**
 * Vacía la caché de imágenes del sistema (disco y memoria) al cerrar sesión: las fotos de un viaje
 * viajan con la cabecera de la sesión y no deben quedar a la vista de la cuenta siguiente. Con la
 * sesión caducada no se borra nada (lo guardado vuelve si entra la misma cuenta). Se registra al
 * importar este módulo; `medios/index.ts` lo importa para que ocurra al arrancar la app.
 */
export async function clearImageCaches(): Promise<void> {
  await Promise.allSettled([Image.clearDiskCache(), Image.clearMemoryCache()]);
}

addAccountDataCleaner(async (_profileId, reason) => {
  if (reason === "signOut") await clearImageCaches();
});
