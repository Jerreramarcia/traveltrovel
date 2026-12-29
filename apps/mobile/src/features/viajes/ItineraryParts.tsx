import { formatMoney } from "@app/shared";
import { colors, controlHeight, radius, SegmentedTabs, spacing, Text, typography } from "@app/ui";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, StyleSheet, Text as NativeText, View } from "react-native";
import type { Stop, Trip } from "./api";
import { formatDuration, formatTravel } from "./format";
import { tripPhase } from "./tripDates";

/** Día con el que abre el itinerario: el de hoy si el viaje está en curso (reloj del destino), si no el 1. */
export const initialDay = (trip: Trip) => tripPhase(trip, new Date()).day ?? 1;

/**
 * Una pestaña por día del viaje. `days` son las píldoras altas del Timeline y de la lectura;
 * `pills` las compactas del editor y de los formularios de una parada.
 */
export function DayTabs({
  dayCount,
  selected,
  onSelect,
  variant = "days",
  disabled = false,
  hint,
}: {
  dayCount: number;
  selected: number;
  onSelect: (day: number) => void;
  variant?: "days" | "pills";
  disabled?: boolean;
  hint?: string;
}) {
  const { t } = useTranslation();
  const items = Array.from({ length: dayCount }, (_, index) => index + 1).map((day) => ({
    value: String(day),
    label: t("viajes.itinerary.day", { day }),
  }));
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      <SegmentedTabs
        items={items}
        value={String(selected)}
        variant={variant}
        disabled={disabled}
        {...(hint === undefined ? {} : { hint })}
        onChange={(value) => {
          onSelect(Number(value));
        }}
      />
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

/** Traslado entre dos paradas: línea discontinua con `≈ 1,2 km · 15 min a pie`. */
export function TravelConnector({ text }: { text: string }) {
  return (
    <View style={styles.travel}>
      <NativeText style={styles.travelText}>{text}</NativeText>
    </View>
  );
}

/** Fila de una parada: hora, nombre y duración y coste; encima, el traslado desde la anterior. */
export function StopRow({
  stop,
  onPress,
  handle,
}: {
  stop: Stop;
  onPress: () => void;
  /** Asa para arrastrar (solo al editar): pasa la fila al aspecto del editor. */
  handle?: ReactNode;
}) {
  const meta = useStopMeta()(stop);
  const label = [stop.startTime, stop.place.name, meta]
    .filter((part) => part !== null && part !== "")
    .join(", ");
  const editing = handle !== undefined;
  return (
    <View style={styles.block}>
      {stop.travelFromPrevious !== null ? (
        <TravelConnector text={formatTravel(stop.travelFromPrevious)} />
      ) : null}
      <View style={[styles.row, editing && styles.rowEditing]}>
        {handle}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          onPress={onPress}
          style={[styles.rowMain, editing && styles.rowMainEditing]}
        >
          <View style={styles.rowText}>
            {stop.startTime !== null ? (
              <NativeText style={styles.time}>{stop.startTime}</NativeText>
            ) : null}
            <NativeText numberOfLines={2} style={styles.name}>
              {stop.place.name}
            </NativeText>
            {meta !== "" ? (
              <NativeText numberOfLines={1} style={styles.meta}>
                {meta}
              </NativeText>
            ) : null}
          </View>
        </Pressable>
      </View>
    </View>
  );
}

/** Las paradas de un día en orden, o el aviso de que no tiene ninguna. */
export function StopList({
  stops,
  emptyText,
  onOpen,
}: {
  stops: Stop[];
  emptyText: string;
  onOpen: (stop: Stop) => void;
}) {
  if (stops.length === 0) return <Text variant="secondary">{emptyText}</Text>;
  return (
    <View>
      {stops.map((stop) => (
        <StopRow
          key={stop.id}
          stop={stop}
          onPress={() => {
            onOpen(stop);
          }}
        />
      ))}
    </View>
  );
}

// Sangría del traslado (46): la línea cae bajo el inicio de la hora, como en los bocetos.
const TRAVEL_INDENT = 46;
// Alto del tramo de traslado entre dos filas (26).
const TRAVEL_HEIGHT = 26;

const styles = StyleSheet.create({
  tabs: { flexDirection: "row", gap: spacing.sm },
  tab: {
    minHeight: controlHeight.min,
    justifyContent: "center",
    paddingHorizontal: spacing.lg3,
    borderRadius: radius.chip + spacing.xxs,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  tabSelected: { backgroundColor: colors.text, borderColor: colors.text },
  tabLabel: { ...typography.label, color: colors.text },
  tabLabelSelected: { color: colors.white },
  // La fila deja su aire de abajo; el traslado lo recupera para pegarse a la fila anterior.
  block: { marginBottom: spacing.sm },
  travel: {
    minHeight: TRAVEL_HEIGHT,
    marginTop: -spacing.sm,
    marginLeft: TRAVEL_INDENT,
    paddingLeft: spacing.md2,
    borderLeftWidth: 2,
    borderLeftColor: colors.borderStrong,
    borderStyle: "dashed",
    justifyContent: "center",
  },
  travelText: { ...typography.captionTiny, color: colors.textSecondary },
  row: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: radius.sm,
    backgroundColor: colors.white,
  },
  rowEditing: {
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    paddingLeft: spacing.sm,
    paddingRight: spacing.sm2,
  },
  rowMain: {
    flex: 1,
    minHeight: controlHeight.min,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.sm2,
  },
  rowMainEditing: { padding: 0 },
  time: { ...typography.captionStrong, color: colors.accent },
  rowText: { flex: 1, minWidth: 0 },
  name: { ...typography.bodyStrong, color: colors.text },
  meta: { ...typography.captionSmall, color: colors.textSecondary },
});
