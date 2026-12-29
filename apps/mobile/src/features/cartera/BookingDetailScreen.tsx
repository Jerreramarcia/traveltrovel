import { formatMoney } from "@app/shared";
import {
  Button,
  colors,
  controlHeight,
  Icon,
  iconSize,
  radius,
  spacing,
  typography,
} from "@app/ui";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { FieldError } from "../../ui";
import { useSession } from "../identidad";
import { useIsOnline } from "../sinconexion";
import { type Trip, TripScreen } from "../viajes";
import type { Booking, BookingFile } from "./api";
import { detailWhen } from "./bookingDates";
import { openBookingFile } from "./openFile";
import { kindLabel, SectionLabel, useBookingFile } from "./parts";
import { canEditBooking } from "./roles";
import { WithBooking } from "./WithBooking";

/**
 * «Detalle de reserva» (boceto ReservaDetalle): título, cuándo, localizador, precio, quién la ve,
 * notas, ficheros y «Ver QR». «Abrir en la web del proveedor» del boceto es de otra fase y no se
 * pinta. «Editar» sale solo a quien puede tocarla.
 */
export function BookingDetailScreen({ tripId, bookingId }: { tripId: string; bookingId: string }) {
  return (
    <WithBooking tripId={tripId} bookingId={bookingId} refreshable>
      {(trip, booking) => <Detail trip={trip} booking={booking} />}
    </WithBooking>
  );
}

function Detail({ trip, booking }: { trip: Trip; booking: Booking }) {
  const { t } = useTranslation();
  const router = useRouter();
  const base = `/viajes/${trip.id}/reserva/${booking.id}`;
  const files = [...booking.files].sort((a, b) => a.position - b.position);
  // Editar la reserva necesita red: sin ella, «Editar» se ve apagado y dice por qué.
  const online = useIsOnline();
  return (
    <TripScreen
      label={t("cartera.detail.label")}
      gap={spacing.md}
      {...(canEditBooking(trip, booking)
        ? {
            action: {
              icon: "pencil" as const,
              label: t("cartera.detail.edit"),
              disabled: !online,
              ...(online ? {} : { hint: t("sinconexion.needsNetwork") }),
              onPress: () => {
                router.push(`${base}/editar`);
              },
            },
          }
        : {})}
    >
      <View style={styles.head}>
        <NativeText style={styles.kind}>{kindLabel(t, booking.kind)}</NativeText>
        <NativeText accessibilityRole="header" style={styles.title}>
          {booking.title}
        </NativeText>
        <NativeText style={styles.when}>{detailWhen(booking)}</NativeText>
      </View>
      <View style={styles.card}>
        {booking.locator === null ? null : (
          <Row label={t("cartera.detail.locator")} value={booking.locator} />
        )}
        {booking.price === null ? null : (
          <Row label={t("cartera.detail.price")} value={formatMoney(booking.price)} />
        )}
        <Row
          label={t("cartera.detail.visibility")}
          value={
            booking.visibility === "private"
              ? t("cartera.detail.private")
              : t("cartera.detail.group")
          }
        />
      </View>
      {booking.code === null ? null : (
        <Button
          label={
            booking.code.format === "qr" ? t("cartera.detail.viewQr") : t("cartera.detail.viewCode")
          }
          variant="dark"
          onPress={() => {
            router.push(`${base}/codigo`);
          }}
        />
      )}
      {booking.notes === null ? null : (
        <View style={styles.notes}>
          <SectionLabel text={t("cartera.detail.notes").toUpperCase()} />
          <NativeText style={styles.notesText}>{booking.notes}</NativeText>
        </View>
      )}
      {files.length === 0 ? null : (
        <View style={styles.files}>
          <SectionLabel text={t("cartera.detail.files")} />
          {files.map((file) => (
            <FileView key={file.id} trip={trip} booking={booking} file={file} />
          ))}
        </View>
      )}
      {booking.createdBy === null ? null : (
        <NativeText style={styles.footnote}>
          {t("cartera.detail.addedBy", { name: booking.createdBy.name })}
        </NativeText>
      )}
    </TripScreen>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <NativeText style={styles.rowLabel}>{label}</NativeText>
      <NativeText style={styles.rowValue}>{value}</NativeText>
    </View>
  );
}

const formatSize = (bytes: number): string =>
  bytes >= 1_048_576
    ? `${(bytes / 1_048_576).toFixed(1).replace(".", ",")} MB`
    : `${String(Math.max(1, Math.round(bytes / 1024)))} KB`;

/**
 * Una imagen se ve entera; un PDF se abre con el visor del sistema. Sin red y sin guardar en el
 * móvil: «Fichero no disponible sin conexión».
 */
function FileView({ trip, booking, file }: { trip: Trip; booking: Booking; file: BookingFile }) {
  const { t } = useTranslation();
  const { session } = useSession();
  const { key, uri, shown } = useBookingFile(trip.id, booking.id, file);
  const [failed, setFailed] = useState(false);
  if (shown.kind === "unavailable") {
    return (
      <View style={styles.unavailable}>
        <Icon name="file" size={iconSize.row} color={colors.textSecondary} />
        <NativeText style={styles.unavailableText}>
          {t("cartera.detail.fileUnavailable")}
        </NativeText>
      </View>
    );
  }
  if (file.contentType !== "application/pdf") {
    return (
      <Image
        testID={`booking-file-${file.id}`}
        accessibilityIgnoresInvertColors
        source={
          shown.kind === "local" ? { uri: shown.uri } : { uri: shown.uri, headers: shown.headers }
        }
        contentFit="contain"
        style={styles.image}
      />
    );
  }
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("cartera.detail.openPdf")}
        onPress={() => {
          if (session === null) return;
          void openBookingFile(session.user.id, { key, uri }, file).then((ok) => {
            setFailed(!ok);
          });
        }}
        style={styles.pdf}
      >
        <Icon name="file" size={iconSize.row} color={colors.accent} />
        <NativeText style={styles.pdfText}>
          {t("cartera.detail.pdf", { size: formatSize(file.size) })}
        </NativeText>
        <Icon name="chevron-right" size={iconSize.text} color={colors.textSecondary} />
      </Pressable>
      {failed ? <FieldError message={t("cartera.detail.openError")} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  head: { gap: spacing.xs },
  kind: { ...typography.caption, color: colors.textSecondary },
  title: { ...typography.title, color: colors.text },
  when: { ...typography.secondary, color: colors.textBody },
  card: {
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md2,
    borderRadius: radius.sm,
    backgroundColor: colors.white,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: spacing.md,
    minHeight: controlHeight.min,
  },
  rowLabel: { ...typography.caption, color: colors.textSecondary },
  rowValue: { ...typography.rowTitle, color: colors.text, flexShrink: 1, textAlign: "right" },
  notes: { gap: spacing.xs },
  notesText: { ...typography.bodyText, color: colors.textBody },
  files: { gap: spacing.sm },
  image: {
    width: "100%",
    aspectRatio: 3 / 4,
    borderRadius: radius.sm,
    backgroundColor: colors.white,
  },
  pdf: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: controlHeight.row,
    paddingHorizontal: spacing.md2,
    borderRadius: radius.sm,
    backgroundColor: colors.white,
  },
  pdfText: { ...typography.rowTitle, color: colors.text, flex: 1 },
  unavailable: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: controlHeight.row,
    paddingHorizontal: spacing.md2,
    borderRadius: radius.sm,
    backgroundColor: colors.white,
  },
  unavailableText: { ...typography.secondary, color: colors.textSecondary, flex: 1 },
  footnote: { ...typography.captionSmall, color: colors.textSecondary },
});
