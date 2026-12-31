import * as ImagePicker from "expo-image-picker";
import { VIDEO_MAX_SECONDS } from "./api";

// Fotos elegidas en la galería que esperan en «Elegir fotos». Solo en memoria (llevan el EXIF con
// la ubicación): nunca van a la caché de consultas ni al disco. Se olvidan al subirlas, al salir de
// la pantalla y al cambiar de cuenta.

let picked: { tripId: string; assets: ImagePickerAsset[] } | null = null;

type ImagePickerAsset = ImagePicker.ImagePickerAsset;

export function setPickedPhotos(tripId: string, assets: ImagePickerAsset[]): void {
  picked = { tripId, assets };
}

/** Las elegidas para ese viaje (sin quitarlas). */
export function peekPickedPhotos(tripId: string): ImagePickerAsset[] {
  return picked?.tripId === tripId ? picked.assets : [];
}

export function clearPickedPhotos(): void {
  picked = null;
}

/**
 * Abre la galería del móvil para elegir varias fotos, con su EXIF (fecha y ubicación para
 * colocarlas). `null` si se cancela. Con `limit`, la galería no deja marcar más (0: sin tope; no
 * todas lo respetan, así que quien llama recorta igualmente).
 */
export async function pickFromGallery(limit = 0): Promise<ImagePickerAsset[] | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsMultipleSelection: true,
    orderedSelection: true,
    selectionLimit: limit,
    exif: true,
    quality: 1,
  });
  return result.canceled || result.assets.length === 0 ? null : result.assets;
}

/**
 * Fotos y vídeos juntos, con las reglas de vídeo de la 6a (en iOS salen recodificados a 720p; la
 * duración y el tamaño se miran al prepararlos). `null` si se cancela.
 */
export async function pickMediaFromGallery(): Promise<ImagePickerAsset[] | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images", "videos"],
    allowsMultipleSelection: true,
    orderedSelection: true,
    selectionLimit: 0,
    exif: true,
    quality: 1,
    videoMaxDuration: VIDEO_MAX_SECONDS,
    // Obsoleta en iOS, pero es lo único que baja el vídeo a 720p desde Expo Go (ver `pickVideo`).
    // eslint-disable-next-line @typescript-eslint/no-deprecated
    videoExportPreset: ImagePicker.VideoExportPreset.H264_1280x720,
    preferredAssetRepresentationMode:
      ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
  });
  return result.canceled || result.assets.length === 0 ? null : result.assets;
}
