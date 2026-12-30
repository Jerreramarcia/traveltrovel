import { File } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import { createVideoPlayer } from "expo-video";
import { VIDEO_MAX_BYTES, VIDEO_MAX_SECONDS } from "./api";

export type PickedVideo = {
  uri: string;
  durationSeconds: number;
  width: number;
  height: number;
  size: number;
};

const LOAD_TIMEOUT_MS = 10_000;

/** Los segundos que dura, leídos del fichero. Lanza si no se pueden saber. */
async function secondsOf(uri: string): Promise<number> {
  const player = createVideoPlayer(uri);
  try {
    if (player.duration > 0) return player.duration;
    return await new Promise<number>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error("VIDEO_UNREADABLE"));
      }, LOAD_TIMEOUT_MS);
      player.addListener("sourceLoad", ({ duration }) => {
        clearTimeout(timer);
        resolve(duration);
      });
    });
  } finally {
    player.release();
  }
}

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
  return asset === undefined ? null : await readVideo(asset);
}

/** Duración y tamaño de un vídeo ya elegido, dentro de los topes. Lanza si no se puede leer. */
export async function readVideo(
  asset: ImagePicker.ImagePickerAsset,
): Promise<PickedVideo | { error: "tooLarge" | "tooLong" }> {
  // La API admite medio segundo de margen.
  // Algunas galerías no la dicen: se lee del fichero antes que mandar 0.
  const durationSeconds =
    asset.duration != null && asset.duration > 0
      ? asset.duration / 1000
      : await secondsOf(asset.uri);
  if (durationSeconds > VIDEO_MAX_SECONDS + 0.5) return { error: "tooLong" };
  const size = new File(asset.uri).size;
  if (size > VIDEO_MAX_BYTES) return { error: "tooLarge" };
  return { uri: asset.uri, durationSeconds, width: asset.width, height: asset.height, size };
}
