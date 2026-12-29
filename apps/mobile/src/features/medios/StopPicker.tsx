import { borderWidth, colors, controlHeight, radius, spacing, typography } from "@app/ui";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import {
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text as NativeText,
  View,
} from "react-native";
import type { Trip } from "../viajes";
import { shortDate } from "./parts";

/**
 * Elegir un día del viaje y, si se quiere, una de sus paradas (recuerdos y «Mover»). Con `sheet`,
 * como en la hoja «Mover a…» (boceto VisorAccionesB): los días en una fila horizontal, con
 * `focusDay` en el centro, y debajo las paradas del día con su hora.
 */
export function StopPicker({
  trip,
  day,
  stopId,
  onChange,
  sheet = false,
  focusDay = null,
  hint,
}: {
  trip: Trip;
  day: number | null;
  stopId: string | null;
  onChange: (day: number, stopId: string | null) => void;
  sheet?: boolean;
  focusDay?: number | null;
  /** Bajo los días, en la hoja: de dónde sale el día propuesto. */
  hint?: string | undefined;
}) {
  const { t } = useTranslation();
  const days = useRef<ScrollViewInstance>(null);
  const width = useRef(0);
  const stops = trip.days.find((d) => d.dayNumber === day)?.stops ?? [];
  const dayLabel = (option: Trip["days"][number]) =>
    t("medios.place.dayOption", { day: option.dayNumber, date: shortDate(option.date) });
  const dayRadios = trip.days.map((option) => {
    const selected = day === option.dayNumber;
    const press = () => {
      onChange(option.dayNumber, null);
    };
    if (!sheet) {
      return (
        <Chip key={option.dayNumber} label={dayLabel(option)} selected={selected} onPress={press} />
      );
    }
    const [name, date] = dayLabel(option).split(" · ");
    return (
      <Pressable
        key={option.dayNumber}
        accessibilityRole="radio"
        accessibilityLabel={dayLabel(option)}
        accessibilityState={{ checked: selected, selected }}
        onPress={press}
        onLayout={(event) => {
          if (option.dayNumber !== focusDay) return;
          const { x, width: own } = event.nativeEvent.layout;
          days.current?.scrollTo({ x: x + own / 2 - width.current / 2, animated: false });
        }}
        style={[styles.dayBox, selected && styles.chipSelected]}
      >
        <NativeText style={[styles.dayName, selected && styles.chipTextSelected]}>
          {name}
        </NativeText>
        <NativeText style={[styles.dayDate, selected && styles.chipTextSelected]}>
          {date}
        </NativeText>
      </Pressable>
    );
  });
  const choices = [
    ...stops.map((stop) => ({ id: stop.id, name: stop.place.name, time: stop.startTime })),
  ];
  const noStop = { id: null, name: t("medios.place.noStop"), time: null };
  return (
    <>
      {sheet ? null : <NativeText style={styles.fieldLabel}>{t("medios.place.day")}</NativeText>}
      {sheet ? (
        <ScrollView
          ref={days}
          horizontal
          accessibilityRole="radiogroup"
          accessibilityLabel={t("medios.place.day")}
          showsHorizontalScrollIndicator={false}
          onLayout={(event) => {
            width.current = event.nativeEvent.layout.width;
          }}
          style={styles.dayScroll}
          contentContainerStyle={styles.dayRow}
        >
          {dayRadios}
        </ScrollView>
      ) : (
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel={t("medios.place.day")}
          style={styles.chips}
        >
          {dayRadios}
        </View>
      )}
      {hint === undefined ? null : <NativeText style={styles.hint}>{hint}</NativeText>}
      {day === null ? null : (
        <>
          {sheet ? null : (
            <NativeText style={styles.fieldLabel}>{t("medios.place.stop")}</NativeText>
          )}
          <View
            accessibilityRole="radiogroup"
            accessibilityLabel={t("medios.place.stop")}
            style={sheet ? styles.rows : styles.chips}
          >
            {(sheet ? [...choices, noStop] : [noStop, ...choices]).map((choice) => {
              const selected = stopId === choice.id;
              const press = () => {
                onChange(day, choice.id);
              };
              return sheet ? (
                <Pressable
                  key={choice.id ?? "none"}
                  accessibilityRole="radio"
                  accessibilityLabel={choice.name}
                  accessibilityState={{ checked: selected, selected }}
                  onPress={press}
                  style={[styles.row, selected && styles.rowSelected]}
                >
                  <View style={[styles.radio, selected && styles.radioSelected]} />
                  <NativeText style={styles.rowName}>{choice.name}</NativeText>
                  {choice.time === null ? null : (
                    <NativeText style={styles.hint}>{choice.time.slice(0, 5)}</NativeText>
                  )}
                </Pressable>
              ) : (
                <Chip
                  key={choice.id ?? "none"}
                  label={choice.name}
                  selected={selected}
                  onPress={press}
                />
              );
            })}
          </View>
        </>
      )}
    </>
  );
}

function Chip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ checked: selected, selected }}
      onPress={onPress}
      style={[styles.chip, selected && styles.chipSelected]}
    >
      <NativeText style={[styles.chipText, selected && styles.chipTextSelected]}>
        {label}
      </NativeText>
    </Pressable>
  );
}

// Medidas del boceto VisorAccionesB.
const DAY_BOX = { width: 81, height: 56 };
const ROW_HEIGHT = 48;
const RADIO = 24;

const styles = StyleSheet.create({
  fieldLabel: { ...typography.captionStrong, color: colors.textBody },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  chip: {
    minHeight: controlHeight.min,
    justifyContent: "center",
    paddingHorizontal: spacing.md2,
    borderRadius: radius.pill,
    borderWidth: borderWidth.thin,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  chipSelected: { backgroundColor: colors.text, borderColor: colors.text },
  chipText: { ...typography.labelSmall, color: colors.text },
  chipTextSelected: { color: colors.white },
  dayScroll: { flexGrow: 0 },
  dayRow: { gap: spacing.sm, flexGrow: 1 },
  dayBox: {
    flexGrow: 1,
    minWidth: DAY_BOX.width,
    minHeight: DAY_BOX.height,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.sm,
    borderWidth: borderWidth.thin,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  dayName: { ...typography.labelSmall, color: colors.text },
  dayDate: { ...typography.captionSmall, color: colors.text },
  hint: { ...typography.captionSmall, color: colors.textSecondary },
  rows: { gap: spacing.xs2 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: ROW_HEIGHT,
    paddingHorizontal: spacing.md2,
    borderRadius: radius.sm,
    borderWidth: borderWidth.strong,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  rowSelected: { borderColor: colors.accent, backgroundColor: colors.accentLight },
  radio: {
    width: RADIO,
    height: RADIO,
    borderRadius: RADIO / 2,
    borderWidth: borderWidth.strong,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  radioSelected: { borderWidth: 7, borderColor: colors.accent },
  rowName: { ...typography.labelSmall, color: colors.text, flex: 1 },
});
