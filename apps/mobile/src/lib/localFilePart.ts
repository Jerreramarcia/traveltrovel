import { File } from "expo-file-system";

/** Un fichero del móvil para subirlo en un `FormData`. */
export type LocalFileRef = { uri: string; name: string; type: string };

/**
 * La parte de fichero de un `FormData` que entiende el `fetch` de Expo (`expo/fetch`, el `fetch`
 * global de la app): un objeto con `name`, `type` y `bytes()`. El `{ uri, name, type }` propio de
 * React Native no le vale: lo rechaza con `Unsupported FormDataPart implementation` antes de
 * enviar nada. Los bytes se leen del disco al enviar, no antes. `type` va en la cabecera de la
 * parte, que es lo que comprueba la API.
 */
export function localFilePart({ uri, name, type }: LocalFileRef): Blob {
  const part = { name, type, bytes: async () => await new File(uri).bytes() };
  // Para `FormData.append` es un `Blob`: `expo/fetch` solo mira `name`, `type` y `bytes()`.
  return part as unknown as Blob;
}
