import { nowInZone } from "@app/shared";
import * as ImagePicker from "expo-image-picker";
import { useTranslation } from "react-i18next";
import { useToast } from "../../lib/toast";
import { requestDeviceLocation, type Trip } from "../viajes";
import { saveToLibrary } from "./saveToLibrary";
import { type PickedPhoto, pickedPhoto } from "./upload";

/** Lo que se espera la ubicación tras hacer una foto; pasado, se sigue sin ella. */
export const LOCATION_TIMEOUT_MS = 8000;

const PICKER: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], exif: true, quality: 1 };

/** La posición del móvil, o `null` si no llega a tiempo, no hay permiso o falla. */
async function locationOrNone() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      resolve(null);
    }, LOCATION_TIMEOUT_MS);
  });
  try {
    return await Promise.race([requestDeviceLocation().catch(() => null), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export type CameraResult =
  { photo: PickedPhoto } | { error: "cameraDenied" | "cameraError" } | null;

/**
 * Hace una foto para el viaje: la deja también en el carrete y, si la cámara no dice cuándo ni
 * dónde, es ahora y (con `locate`) aquí. `null` si se cancela.
 */
export function useTakePhoto() {
  const { t } = useTranslation();
  const toast = useToast();

  // La foto hecha aquí se queda también en el carrete; si no se puede, se sigue igual.
  const keepInLibrary = async (uri: string) => {
    try {
      if ((await saveToLibrary(uri)) === "denied") {
        toast.show({ message: t("medios.viewer.saveDenied") });
      }
    } catch {
      toast.show({ message: t("medios.viewer.saveError") });
    }
  };

  return async (
    trip: Trip,
    { locate, onLocating }: { locate: boolean; onLocating?: () => void },
  ): Promise<CameraResult> => {
    let asset: ImagePicker.ImagePickerAsset | undefined;
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) return { error: "cameraDenied" };
      const result = await ImagePicker.launchCameraAsync(PICKER);
      asset = result.canceled ? undefined : result.assets[0];
    } catch {
      return { error: "cameraError" };
    }
    if (asset === undefined) return null;
    void keepInLibrary(asset.uri);
    const photo = pickedPhoto(asset);
    if (photo.takenAt === null) {
      const now = nowInZone(trip.timeZone, new Date());
      photo.takenAt = `${now.date}T${now.time}`;
    }
    if (locate && photo.coords === null) {
      onLocating?.();
      photo.coords = await locationOrNone();
    }
    return { photo };
  };
}
