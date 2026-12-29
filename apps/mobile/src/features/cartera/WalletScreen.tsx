import type { ReactNode } from "react";
import {
  borderWidth,
  Button,
  colors,
  controlHeight,
  hitSlopTo44,
  Icon,
  iconSize,
  radius,
  spacing,
  typography,
  opacity,
} from "@app/ui";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { QueryErrorCard } from "../../ui";
import { NeedsNetwork, useIsOnline } from "../sinconexion";
import { type Trip, TripScreen, WithTrip } from "../viajes";
import type { Booking } from "./api";
import { dayLabel } from "./bookingDates";
import { bookingSubtitle, KindTile, SectionLabel } from "./parts";
import { bookingsKey, useBookings } from "./useBookings";

/**
 * «Cartera» (boceto 7): las reservas del viaje agrupadas por su fecha de inicio, cada una con
 * «Ver» o «Ver QR». El correo para reenviar reservas y «Copiar» del boceto son de otra fase y no
 * se pintan. Cualquiera del viaje puede añadir reservas (las suyas, al menos «Solo para mí»).
 */
export function WalletScreen({
  tripId,
  addButton,
}: {
  tripId: string;
  /** La cámara de «Añadir», junto al título (la pone la ruta). */
  addButton?: ReactNode;
}) {
  const queryClient = useQueryClient();
  return (
    <WithTrip
      tripId={tripId}
      refreshable
      tabs
      alsoRefresh={[
        async () => {
          await queryClient.refetchQueries({ queryKey: bookingsKey(tripId) });
        },
      ]}
    >
      {(trip) => <Wallet trip={trip} addButton={addButton} />}
    </WithTrip>
  );
}

/** Reservas por fecha de inicio, en orden de fecha y hora (sin hora, al principio del día). */
function groupByDay(bookings: Booking[]): { date: string; bookings: Booking[] }[] {
  const sorted = [...bookings].sort(
    (a, b) =>
      a.startDate.localeCompare(b.startDate) ||
      (a.startTime ?? "").localeCompare(b.startTime ?? ""),
  );
  const groups: { date: string; bookings: Booking[] }[] = [];
  for (const booking of sorted) {
    const last = groups[groups.length - 1];
    if (last?.date === booking.startDate) last.bookings.push(booking);
    else groups.push({ date: booking.startDate, bookings: [booking] });
  }
  return groups;
}

function Wallet({ trip, addButton }: { trip: Trip; addButton: ReactNode }) {
  const { t } = useTranslation();
  const router = useRouter();
  const bookings = useBookings(trip.id);
  // Guardar una reserva necesita red.
  const online = useIsOnline();
  const offlineHint = online ? {} : { hint: t("sinconexion.needsNetwork") };
  const add = () => {
    router.push(`/viajes/${trip.id}/reserva/nueva`);
  };
  const data = bookings.data;
  return (
    <TripScreen
      titleAccessory={addButton}
      tabs
      label={t("cartera.tripLabel", { trip: trip.name, count: trip.dayCount })}
      title={t("cartera.title")}
      titleSize="largeTitle"
      gap={spacing.sm}
    >
      {data === undefined ? (
        bookings.isError ? (
          <QueryErrorCard
            message={t("cartera.list.error")}
            onRetry={() => {
              void bookings.refetch();
            }}
          />
        ) : null
      ) : data.length === 0 ? (
        <View style={styles.empty}>
          <NativeText accessibilityRole="header" style={styles.emptyTitle}>
            {t("cartera.list.emptyTitle")}
          </NativeText>
          <NativeText style={styles.emptyBody}>{t("cartera.list.emptyBody")}</NativeText>
          <Button
            label={t("cartera.list.add")}
            icon="plus"
            disabled={!online}
            {...offlineHint}
            onPress={add}
          />
          <NeedsNetwork />
        </View>
      ) : (
        <>
          <View style={styles.savedRow}>
            <SectionLabel text={t("cartera.list.saved")} />
            <NativeText style={styles.offline}>{t("cartera.list.offline")}</NativeText>
          </View>
          {groupByDay(data).map((group) => (
            <View key={group.date} style={styles.group}>
              <NativeText accessibilityRole="header" style={styles.day}>
                {dayLabel(group.date)}
              </NativeText>
              {group.bookings.map((booking) => (
                <BookingRow key={booking.id} trip={trip} booking={booking} />
              ))}
            </View>
          ))}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("cartera.list.add")}
            {...(online ? {} : { accessibilityHint: t("sinconexion.needsNetwork") })}
            accessibilityState={{ disabled: !online }}
            disabled={!online}
            onPress={add}
            style={[styles.addRow, !online && styles.disabled]}
          >
            <Icon name="plus" size={iconSize.text} color={colors.textBody} strokeWidth={2} />
            <NativeText style={styles.addText}>{t("cartera.list.add")}</NativeText>
          </Pressable>
          <NeedsNetwork />
        </>
      )}
    </TripScreen>
  );
}

function BookingRow({ trip, booking }: { trip: Trip; booking: Booking }) {
  const { t } = useTranslation();
  const router = useRouter();
  const base = `/viajes/${trip.id}/reserva/${booking.id}`;
  const subtitle = bookingSubtitle(t, booking);
  const open = () => {
    router.push(base);
  };
  const body = (
    <>
      <KindTile booking={booking} />
      <View style={styles.rowText}>
        <NativeText numberOfLines={2} style={styles.rowTitle}>
          {booking.title}
        </NativeText>
        {subtitle === "" ? null : (
          <NativeText numberOfLines={2} style={styles.rowSubtitle}>
            {subtitle}
          </NativeText>
        )}
      </View>
    </>
  );
  // Con código: la fila abre el detalle y «Ver QR», el código. Sin código, toda la fila es «Ver».
  if (booking.code !== null) {
    return (
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={booking.title}
          onPress={open}
          style={styles.rowMain}
        >
          {body}
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("cartera.list.viewQrLabel", { title: booking.title })}
          onPress={() => {
            router.push(`${base}/codigo`);
          }}
          hitSlop={hitSlopTo44(controlHeight.compact)}
          style={[styles.chip, styles.chipQr]}
        >
          <NativeText style={[styles.chipText, styles.chipTextQr]}>
            {t("cartera.list.viewQr")}
          </NativeText>
        </Pressable>
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("cartera.list.viewLabel", { title: booking.title })}
      onPress={open}
      style={styles.row}
    >
      <View style={styles.rowMain}>{body}</View>
      <View style={styles.chip}>
        <NativeText style={styles.chipText}>{t("cartera.list.view")}</NativeText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  savedRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  offline: { ...typography.captionStrong, color: colors.accent },
  group: { gap: spacing.sm },
  day: { ...typography.captionStrong, color: colors.textBody, marginTop: spacing.xs },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: 68,
    padding: spacing.md,
    borderRadius: radius.sm,
    backgroundColor: colors.white,
  },
  rowMain: { flex: 1, flexDirection: "row", alignItems: "center", gap: spacing.md },
  rowText: { flex: 1, minWidth: 0 },
  rowTitle: { ...typography.bodyStrong, color: colors.text },
  rowSubtitle: { ...typography.captionSmall, color: colors.textSecondary },
  chip: {
    minHeight: controlHeight.compact,
    justifyContent: "center",
    paddingHorizontal: spacing.md2,
    borderRadius: radius.chip,
    borderWidth: borderWidth.strong,
    borderColor: colors.text,
  },
  chipQr: { borderColor: colors.cta, backgroundColor: colors.cta },
  chipText: { ...typography.labelSmall, color: colors.text },
  chipTextQr: { color: colors.white },
  addRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    minHeight: 52,
    marginTop: spacing.xs,
    borderRadius: radius.sm,
    borderWidth: borderWidth.strong,
    borderStyle: "dashed",
    borderColor: colors.borderInput,
  },
  addText: { ...typography.label, color: colors.textBody },
  disabled: { opacity: opacity.disabled },
  empty: { gap: spacing.md, alignItems: "stretch", paddingVertical: spacing.lg },
  emptyTitle: { ...typography.headline, color: colors.text },
  emptyBody: { ...typography.secondary, color: colors.textBody },
});
