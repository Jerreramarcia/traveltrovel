import { File, Paths } from "expo-file-system";
import { Asset, getPermissionsAsync, requestPermissionsAsync } from "expo-media-library";
import { downloadWithSession } from "../sinconexion";

export type SaveResult = "saved" | "denied";

/** Permiso de solo escritura: se pide la primera vez; concedido, no se vuelve a preguntar. */
async function canWrite(): Promise<boolean> {
  const current = await getPermissionsAsync(true);
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  return (await requestPermissionsAsync(true)).granted;
}

/** Guarda en el carrete un fichero del móvil. Lanza si el sistema no puede guardarlo. */
export async function saveToLibrary(uri: string): Promise<SaveResult> {
  if (!(await canWrite())) return "denied";
  await Asset.create(uri);
  return "saved";
}

/**
 * Guarda una foto o un vídeo del viaje: lo baja con la sesión de la cuenta a un fichero temporal,
 * lo pasa al carrete y borra el temporal. Sin permiso no se baja nada.
 */
export async function saveRemoteToLibrary(
  profileId: string,
  url: string,
  fileName: string,
): Promise<SaveResult> {
  if (!(await canWrite())) return "denied";
  const file = new File(Paths.cache, fileName);
  try {
    await downloadWithSession(profileId, url)(file);
    await Asset.create(file.uri);
    return "saved";
  } finally {
    if (file.exists) file.delete();
  }
}
