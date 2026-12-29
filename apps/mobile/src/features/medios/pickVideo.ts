import { File } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import { VIDEO_MAX_BYTES, VIDEO_MAX_SECONDS } from "./api";

export type PickedVideo = {
  uri: string;
  durationSeconds: number;
  width: number;
  height: number;
  size: number;
};

/**
 * Elige un vídeo de la galería. En iOS sale recodificado a 720p (`Compatible` es lo que hace que la
 * recodificación funcione; tarda unos segundos); en Android sale tal cual, así que aquí se miran la
 * duración y el tamaño antes de subir nada. `null` si se cancela.
 */
export async function pickVideo(): Promise<PickedVideo | { error: "tooLarge" | "tooLong" } | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["videos"],
    videoMaxDuration: VIDEO_MAX_SECONDS,
    // Obsoleta en iOS, pero es lo único que baja el vídeo a 720p desde Expo Go (probado en iPhone).
    // eslint-disable-next-line @typescript-eslint/no-deprecated
    videoExportPreset: ImagePicker.VideoExportPreset.H264_1280x720,
    preferredAssetRepresentationMode:
      ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
  });
  const asset = result.canceled ? undefined : result.assets[0];
  if (asset === undefined) return null;
  // La API admite medio segundo de margen.
  const durationSeconds = (asset.duration ?? 0) / 1000;
  if (durationSeconds > VIDEO_MAX_SECONDS + 0.5) return { error: "tooLong" };
  const size = new File(asset.uri).size;
  if (size > VIDEO_MAX_BYTES) return { error: "tooLarge" };
  return { uri: asset.uri, durationSeconds, width: asset.width, height: asset.height, size };
}
