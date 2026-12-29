import { inspectJpegMetadata, stripJpegMetadata } from "@app/shared";
import { File } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import type { ImagePickerAsset } from "expo-image-picker";
import { PHOTO_MAX_BYTES, THUMB_MAX_BYTES } from "./api";

/** Lado mayor de la foto que se sube y de su miniatura. */
const IMAGE_SIDE = 2048;
const THUMB_SIDE = 400;
/** Calidad JPEG; si aun así pesa más de lo que admite la API, se repite con la segunda. */
const QUALITIES = [0.8, 0.6] as const;

export type PreparedPhoto = {
  image: { uri: string; width: number; height: number };
  thumb: { uri: string };
};

/**
 * Quita los metadatos del fichero recodificado y lo vuelve a escribir: `jpegData` de UIKit (iOS)
 * deja un APP1 Exif pequeño (orientación, espacio de color, tamaño) que el servidor rechaza;
 * Android solo escribe JFIF y el fichero sale igual. Antes de escribir, la misma comprobación que
 * hace el servidor. Lanza `JPEG_UNREADABLE` si no se puede recorrer.
 */
export async function stripMetadata(uri: string): Promise<void> {
  const file = new File(uri);
  const stripped = stripJpegMetadata(await file.bytes());
  if (inspectJpegMetadata(stripped) !== "none") throw new Error("PHOTO_HAS_METADATA");
  await file.write(stripped);
}

export async function encode(
  source: { uri: string; width: number; height: number },
  side: number,
  maxBytes: number,
): Promise<{ uri: string; width: number; height: number }> {
  for (const compress of QUALITIES) {
    const context = ImageManipulator.manipulate(source.uri);
    // Solo se reduce, nunca se amplía. Sin reducir se redibuja igualmente (`rotate(0)`): la
    // orientación queda en los píxeles, no en un Exif que luego se quita.
    if (Math.max(source.width, source.height) > side) {
      context.resize(source.width >= source.height ? { width: side } : { height: side });
    } else {
      context.rotate(0);
    }
    const image = await (
      await context.renderAsync()
    ).saveAsync({ format: SaveFormat.JPEG, compress });
    if (new File(image.uri).size <= maxBytes) {
      await stripMetadata(image.uri);
      return { uri: image.uri, width: image.width, height: image.height };
    }
  }
  throw new Error("PHOTO_TOO_LARGE");
}

/**
 * La foto lista para subir: lado mayor de 2048 px y miniatura de 400 px, en JPEG a 0,8 (a 0,6 si
 * pasa del tope). Recodificar con `expo-image-manipulator` deja fuera el EXIF del original, también
 * la ubicación, y después se quitan los metadatos que añade el propio codificador (iOS): el fichero
 * original nunca se sube. Falla si no se puede procesar o sigue pesando demasiado.
 */
export async function preparePhoto(asset: ImagePickerAsset): Promise<PreparedPhoto> {
  const image = await encode(asset, IMAGE_SIDE, PHOTO_MAX_BYTES);
  // La miniatura sale de la grande, que ya no lleva metadatos.
  const thumb = await encode(image, THUMB_SIDE, THUMB_MAX_BYTES);
  return { image, thumb: { uri: thumb.uri } };
}
