import { borderWidth, colors, controlHeight, radius, spacing, typography } from "@app/ui";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import type { Trip } from "../viajes";
import { shortDate } from "./parts";

/** Elegir un día del viaje y, si se quiere, una de sus paradas («Colocar foto» y recuerdos). */
export function StopPicker({
  trip,
  day,
  stopId,
  onChange,
}: {
  trip: Trip;
  day: number | null;
  stopId: string | null;
  onChange: (day: number, stopId: string | null) => void;
}) {
  const { t } = useTranslation();
  const stops = trip.days.find((d) => d.dayNumber === day)?.stops ?? [];
  return (
    <>
      <NativeText style={styles.fieldLabel}>{t("medios.place.day")}</NativeText>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={t("medios.place.day")}
        style={styles.chips}
      >
        {trip.days.map((option) => (
          <Chip
            key={option.dayNumber}
            label={t("medios.place.dayOption", {
              day: option.dayNumber,
              date: shortDate(option.date),
            })}
            selected={day === option.dayNumber}
            onPress={() => {
              onChange(option.dayNumber, null);
            }}
          />
        ))}
      </View>
      {day === null ? null : (
        <>
          <NativeText style={styles.fieldLabel}>{t("medios.place.stop")}</NativeText>
          <View
            accessibilityRole="radiogroup"
            accessibilityLabel={t("medios.place.stop")}
            style={styles.chips}
          >
            <Chip
              label={t("medios.place.noStop")}
              selected={stopId === null}
              onPress={() => {
                onChange(day, null);
              }}
            />
            {stops.map((stop) => (
              <Chip
                key={stop.id}
                label={stop.place.name}
                selected={stopId === stop.id}
                onPress={() => {
                  onChange(day, stop.id);
                }}
              />
            ))}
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
});
