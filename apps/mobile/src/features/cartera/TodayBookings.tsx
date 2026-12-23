import { nowInZone } from "@app/shared";
import { colors, radius, spacing, typography } from "@app/ui";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { useTrip } from "../viajes";
import { type BookingOnDay, bookingsOnDay } from "./bookingsOnDay";
import { useBookings } from "./useBookings";
import { bookingSubtitle, KindTile, SectionLabel } from "./parts";

/** Cada minuto se mira si cambió el día del destino. */
const DAY_TICK_MS = 60_000;

/**
 * Reservas del día de hoy del viaje, para `TodayScreen.extra`: «hoy» es el día del destino, como
 * en «Hoy». Sin viaje, sin reservas o sin reservas ese día, no pinta nada.
 */
export function TodayBookingsOfTrip({ tripId }: { tripId: string }) {
  const trip = useTrip(tripId);
  const bookings = useBookings(tripId);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(new Date());
    }, DAY_TICK_MS);
    return () => {
      clearInterval(timer);
    };
  }, []);
  if (trip.data === undefined || bookings.data === undefined) return null;
  const today = nowInZone(trip.data.timeZone, now).date;
  return <TodayBookings tripId={tripId} entries={bookingsOnDay(bookings.data, today)} />;
}

/** Las reservas del día debajo de las paradas de «Hoy». Cada fila abre su detalle. */
export function TodayBookings({ tripId, entries }: { tripId: string; entries: BookingOnDay[] }) {
  const { t } = useTranslation();
  const router = useRouter();
  if (entries.length === 0) return null;
  return (
    <View style={styles.list}>
      <SectionLabel text={t("cartera.today.title")} />
      {entries.map(({ booking, night }) => {
        const subtitle = bookingSubtitle(t, booking, night);
        return (
          <Pressable
            key={booking.id}
            accessibilityRole="button"
            accessibilityLabel={subtitle === "" ? booking.title : `${booking.title}, ${subtitle}`}
            onPress={() => {
              router.push(`/viajes/${tripId}/reserva/${booking.id}`);
            }}
            style={styles.row}
          >
            <KindTile booking={booking} />
            <View style={styles.text}>
              <NativeText numberOfLines={2} style={styles.title}>
                {booking.title}
              </NativeText>
              {subtitle === "" ? null : (
                <NativeText numberOfLines={2} style={styles.subtitle}>
                  {subtitle}
                </NativeText>
              )}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.sm },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: 68,
    padding: spacing.md,
    borderRadius: radius.sm,
    backgroundColor: colors.white,
  },
  text: { flex: 1, minWidth: 0 },
  title: { ...typography.bodyStrong, color: colors.text },
  subtitle: { ...typography.captionSmall, color: colors.textSecondary },
});
