import { colors, radius, spacing, typography } from "@app/ui";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import type { Booking } from "./api";
import { bookingSubtitle, KindTile, SectionLabel } from "./parts";

/**
 * Reservas para «Hoy», debajo de las paradas: la ruta de Hoy le pasa las del día (`viajes` no
 * conoce la Cartera). Sin reservas no pinta nada. Cada fila abre su detalle.
 */
export function TodayBookings({ tripId, bookings }: { tripId: string; bookings: Booking[] }) {
  const { t } = useTranslation();
  const router = useRouter();
  if (bookings.length === 0) return null;
  return (
    <View style={styles.list}>
      <SectionLabel text={t("cartera.today.title")} />
      {bookings.map((booking) => {
        const subtitle = bookingSubtitle(t, booking);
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
