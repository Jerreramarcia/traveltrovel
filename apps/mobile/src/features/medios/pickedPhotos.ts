import * as ImagePicker from "expo-image-picker";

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
 * colocarlas). `null` si se cancela.
 */
export async function pickFromGallery(): Promise<ImagePickerAsset[] | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsMultipleSelection: true,
    orderedSelection: true,
    selectionLimit: 0,
    exif: true,
    quality: 1,
  });
  return result.canceled || result.assets.length === 0 ? null : result.assets;
}
