import type { ReactNode } from "react";
import { colors, fonts, radius, spacing } from "@app/ui";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, StyleSheet, Text as NativeText, View } from "react-native";
import type { Stop, Trip } from "./api";
import { formatDuration, formatMoney, formatTravel } from "./format";
import { tripPhase } from "./tripDates";

/** Día con el que abre el itinerario: el de hoy si el viaje está en curso (reloj del destino), si no el 1. */
export const initialDay = (trip: Trip) => tripPhase(trip, new Date()).day ?? 1;

/** Una pestaña por día del viaje. */
export function DayTabs({
  dayCount,
  selected,
  onSelect,
}: {
  dayCount: number;
  selected: number;
  onSelect: (day: number) => void;
}) {
  const { t } = useTranslation();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="tablist">
      <View style={styles.tabs}>
        {Array.from({ length: dayCount }, (_, index) => index + 1).map((day) => (
          <Pressable
            key={day}
            accessibilityRole="tab"
            accessibilityLabel={t("viajes.itinerary.day", { day })}
            accessibilityState={{ selected: day === selected }}
            onPress={() => {
              onSelect(day);
            }}
            style={[styles.tab, day === selected && styles.tabSelected]}
          >
            <NativeText style={[styles.tabLabel, day === selected && styles.tabLabelSelected]}>
              {t("viajes.itinerary.day", { day })}
            </NativeText>
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}

/** «Plan» (esta pantalla) y «Hoy»: solo se ofrece mientras el viaje está en curso. */
export function PlanTodayTabs({ onToday }: { onToday: () => void }) {
  const { t } = useTranslation();
  return (
    <View accessibilityLabel={t("viajes.itinerary.tabsLabel")} style={styles.tabs}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: true, disabled: true }}
        style={[styles.tab, styles.tabSelected]}
      >
        <NativeText style={[styles.tabLabel, styles.tabLabelSelected]}>
          {t("viajes.itinerary.tabPlan")}
        </NativeText>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: false }}
        onPress={onToday}
        style={styles.tab}
      >
        <NativeText style={styles.tabLabel}>{t("viajes.itinerary.tabToday")}</NativeText>
      </Pressable>
    </View>
  );
}

/** `1 h · ≈ 6 €`, `2 h · gratis`: lo que se sabe de la parada además de su hora. */
export function useStopMeta() {
  const { t } = useTranslation();
  return (stop: Stop) =>
    [
      stop.durationMinutes === null ? null : formatDuration(stop.durationMinutes),
      stop.estimatedCost === null
        ? null
        : stop.estimatedCost.amountMinor === 0
          ? t("viajes.itinerary.free")
          : t("viajes.itinerary.approx", { amount: formatMoney(stop.estimatedCost) }),
    ]
      .filter((part) => part !== null)
      .join(" · ");
}

/** Fila de una parada: hora, nombre y duración y coste; encima, el traslado desde la anterior. */
export function StopRow({
  stop,
  onPress,
  handle,
}: {
  stop: Stop;
  onPress: () => void;
  /** Asa para arrastrar (solo al editar). */
  handle?: ReactNode;
}) {
  const meta = useStopMeta()(stop);
  const label = [stop.startTime, stop.place.name, meta]
    .filter((part) => part !== null && part !== "")
    .join(", ");
  return (
    <View style={styles.block}>
      {stop.travelFromPrevious !== null ? (
        <NativeText style={styles.travel}>{formatTravel(stop.travelFromPrevious)}</NativeText>
      ) : null}
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          onPress={onPress}
          style={styles.rowMain}
        >
          <NativeText style={styles.time}>{stop.startTime ?? "—"}</NativeText>
          <View style={styles.rowText}>
            <NativeText style={styles.name}>{stop.place.name}</NativeText>
            {meta !== "" ? <NativeText style={styles.meta}>{meta}</NativeText> : null}
          </View>
        </Pressable>
        {handle}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: "row", gap: spacing.sm },
  tab: {
    minHeight: 40,
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: "#FFFFFF",
  },
  tabSelected: { backgroundColor: colors.accent, borderColor: colors.accent },
  tabLabel: { fontFamily: fonts.body, fontSize: 14, fontWeight: "600", color: colors.text },
  tabLabelSelected: { color: "#FFFFFF" },
  block: { gap: spacing.xs },
  travel: {
    fontFamily: fonts.body,
    fontSize: 12.5,
    color: colors.textSecondary,
    paddingLeft: spacing.lg,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: "#FFFFFF",
  },
  rowMain: {
    flex: 1,
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  time: {
    width: 48,
    fontFamily: fonts.body,
    fontSize: 14,
    fontWeight: "600",
    color: colors.accent,
  },
  rowText: { flex: 1, gap: 2 },
  name: { fontFamily: fonts.body, fontSize: 15, fontWeight: "600", color: colors.text },
  meta: { fontFamily: fonts.body, fontSize: 13, color: colors.textSecondary },
});
