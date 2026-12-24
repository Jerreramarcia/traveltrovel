import { colors, Icon, type IconName, spacing, typography, controlHeight } from "@app/ui";
import type { TFunction } from "i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { useOfflineFile } from "../sinconexion";
import {
  type Booking,
  type BookingFile,
  type BookingKind,
  bookingFileKey,
  bookingFileUri,
} from "./api";
import { listWhen } from "./bookingDates";

// Piezas compartidas de las pantallas de la Cartera.

const KIND_ICONS: Record<BookingKind, IconName> = {
  flight: "plane",
  lodging: "bed",
  transport: "map",
  activity: "ticket",
  other: "file",
};

export const kindLabel = (t: TFunction, kind: BookingKind): string => t(`cartera.kinds.${kind}`);

/**
 * Subtítulo de una fila: cuándo (o «Noche n de N» en Hoy), el localizador y si es solo tuya.
 */
export function bookingSubtitle(
  t: TFunction,
  booking: Booking,
  night?: { n: number; of: number },
): string {
  return [
    night === undefined ? listWhen(booking) : t("cartera.today.night", night),
    booking.locator === null ? null : t("cartera.list.locator", { locator: booking.locator }),
    booking.visibility === "private" ? t("cartera.list.private") : null,
  ]
    .filter((part): part is string => part !== null)
    .join(" · ");
}

/** Recuadro con el icono del tipo: rojo si la reserva lleva código, como «Ver QR» (boceto 7). */
export function KindTile({ booking }: { booking: Pick<Booking, "kind" | "code"> }) {
  const withCode = booking.code !== null;
  return (
    <View style={[styles.tile, withCode && styles.tileCode]}>
      <Icon
        name={KIND_ICONS[booking.kind]}
        size={22}
        color={withCode ? colors.cta : colors.accent}
      />
    </View>
  );
}

/** Etiqueta en mayúsculas de una sección («RESERVAS GUARDADAS», «Lun 14 oct»). */
export function SectionLabel({ text }: { text: string }) {
  return (
    <NativeText accessibilityRole="header" style={styles.section}>
      {text}
    </NativeText>
  );
}

/**
 * Un fichero de reserva: el guardado en el móvil de la cuenta, con red desde la API (con la
 * cabecera de la sesión: los ficheros nunca son públicos, y se guarda para después), o ninguno.
 */
export function useBookingFile(tripId: string, bookingId: string, file: BookingFile) {
  const key = bookingFileKey(tripId, bookingId, file);
  const uri = bookingFileUri(tripId, bookingId, file.id);
  return { key, uri, shown: useOfflineFile(key, uri) };
}

const styles = StyleSheet.create({
  tile: {
    width: controlHeight.min,
    minHeight: controlHeight.min,
    borderRadius: spacing.md,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.accentLight,
  },
  tileCode: { backgroundColor: colors.dangerLight },
  section: { ...typography.labelSmall, color: colors.textSecondary },
});
