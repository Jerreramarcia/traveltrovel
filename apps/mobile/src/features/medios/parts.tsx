import { coverGradientFor, coverGradientPoints } from "@app/ui";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import type { ReactNode } from "react";
import { type StyleProp, StyleSheet, type ViewStyle } from "react-native";
import { useSession } from "../identidad";
import { useIsWifi, useOfflineFile } from "../sinconexion";
import { photoUri } from "./api";
import { photoThumbKey } from "./usePhotos";

// Piezas del álbum. Fechas en español, como en `viajes/tripDates` y `cartera/bookingDates`: la
// interfaz solo está en español.

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const WEEKDAYS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

function parts(date: string) {
  const [year = 0, month = 1, day = 1] = date.split("-").map(Number);
  return { year, month, day, monthName: MONTHS[month - 1] ?? "" };
}

/** `14 oct`. */
export function shortDate(date: string): string {
  const { day, monthName } = parts(date);
  return `${String(day)} ${monthName}`;
}

/** `Lun 14`. */
export function weekdayDate(date: string): string {
  const { year, month, day } = parts(date);
  const weekday = WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()] ?? "";
  return `${weekday} ${String(day)}`;
}

/** `oct 2030`. */
export function monthYear(date: string): string {
  const { year, monthName } = parts(date);
  return `${monthName} ${String(year)}`;
}

/** `14 al 17 oct` o `30 oct al 2 nov`. */
export function rangeText(startDate: string, endDate: string): string {
  const start = parts(startDate);
  const end = parts(endDate);
  return start.month === end.month && start.year === end.year
    ? `${String(start.day)} al ${String(end.day)} ${end.monthName}`
    : `${shortDate(startDate)} al ${shortDate(endDate)}`;
}

/**
 * Origen de imagen de una foto o su miniatura: la dirección de la API con la cabecera de la sesión
 * (las fotos nunca son públicas).
 */
export function usePhotoSource(
  tripId: string,
  photoId: string,
  size: "image" | "thumb",
): { uri: string; headers: { Authorization: string } } {
  const { session } = useSession();
  return {
    uri: photoUri(tripId, photoId, size),
    headers: { Authorization: `Bearer ${session?.accessToken ?? ""}` },
  };
}

/**
 * Hueco de una foto: el degradado de los bocetos (siempre el mismo para la misma foto) mientras
 * llega la imagen o si no se puede cargar, y la imagen encima.
 */
export function PhotoSlot({
  id,
  source,
  testID,
  fit = "cover",
  style,
  children,
}: {
  id: string;
  source: { uri: string; headers?: Record<string, string> } | null;
  testID?: string;
  fit?: "cover" | "contain";
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}) {
  return (
    <LinearGradient
      colors={coverGradientFor(id)}
      start={coverGradientPoints.start}
      end={coverGradientPoints.end}
      style={[styles.slot, style]}
    >
      {source === null ? null : (
        <Image
          {...(testID === undefined ? {} : { testID })}
          accessibilityIgnoresInvertColors
          source={source}
          contentFit={fit}
          style={StyleSheet.absoluteFill}
        />
      )}
      {children}
    </LinearGradient>
  );
}

/**
 * Miniatura de una foto del álbum: la guardada en el móvil o, con red, desde la API (con wifi se
 * guarda para después). Sin red y sin guardar, solo el degradado.
 */
export function PhotoThumb({
  tripId,
  photoId,
  style,
  children,
}: {
  tripId: string;
  photoId: string;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}) {
  const wifi = useIsWifi();
  const shown = useOfflineFile(photoThumbKey(tripId, photoId), photoUri(tripId, photoId, "thumb"), {
    save: wifi,
  });
  const source =
    shown.kind === "unavailable"
      ? null
      : shown.kind === "local"
        ? { uri: shown.uri }
        : { uri: shown.uri, headers: shown.headers };
  return (
    <PhotoSlot id={photoId} source={source} testID={`photo-thumb-${photoId}`} style={style}>
      {children}
    </PhotoSlot>
  );
}

const styles = StyleSheet.create({
  slot: { overflow: "hidden" },
});
