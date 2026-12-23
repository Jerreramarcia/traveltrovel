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

async function encode(
  source: { uri: string; width: number; height: number },
  side: number,
  maxBytes: number,
): Promise<{ uri: string; width: number; height: number }> {
  for (const compress of QUALITIES) {
    const context = ImageManipulator.manipulate(source.uri);
    // Solo se reduce, nunca se amplía.
    if (Math.max(source.width, source.height) > side) {
      context.resize(source.width >= source.height ? { width: side } : { height: side });
    }
    const image = await (
      await context.renderAsync()
    ).saveAsync({ format: SaveFormat.JPEG, compress });
    if (new File(image.uri).size <= maxBytes) {
      return { uri: image.uri, width: image.width, height: image.height };
    }
  }
  throw new Error("PHOTO_TOO_LARGE");
}

/**
 * La foto lista para subir: lado mayor de 2048 px y miniatura de 400 px, en JPEG a 0,8 (a 0,6 si
 * pasa del tope). Recodificar con `expo-image-manipulator` quita el EXIF, también la ubicación:
 * el fichero original nunca se sube. Falla si no se puede procesar o sigue pesando demasiado.
 */
export async function preparePhoto(asset: ImagePickerAsset): Promise<PreparedPhoto> {
  const image = await encode(asset, IMAGE_SIDE, PHOTO_MAX_BYTES);
  // La miniatura sale de la grande, que ya no lleva metadatos.
  const thumb = await encode(image, THUMB_SIDE, THUMB_MAX_BYTES);
  return { image, thumb: { uri: thumb.uri } };
}
