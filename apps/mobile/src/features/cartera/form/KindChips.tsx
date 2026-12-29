import { BOOKING_KINDS } from "@app/contracts/schemas";
import { borderWidth, colors, controlHeight, radius, spacing, typography } from "@app/ui";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import type { BookingKind } from "../api";
import { kindLabel } from "../parts";

/** «Tipo de reserva»: una ficha por tipo, una sola elegida. */
export function KindChips({
  value,
  onChange,
}: {
  value: BookingKind;
  onChange: (kind: BookingKind) => void;
}) {
  const { t } = useTranslation();
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={t("cartera.form.kind")}
      style={styles.chips}
    >
      {BOOKING_KINDS.map((option) => (
        <Pressable
          key={option}
          accessibilityRole="radio"
          accessibilityLabel={kindLabel(t, option)}
          accessibilityState={{ checked: value === option, selected: value === option }}
          onPress={() => {
            onChange(option);
          }}
          style={[styles.chip, value === option && styles.chipSelected]}
        >
          <NativeText style={[styles.chipText, value === option && styles.chipTextSelected]}>
            {kindLabel(t, option)}
          </NativeText>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  chip: {
    minHeight: controlHeight.min,
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    borderWidth: borderWidth.thin,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  chipSelected: { backgroundColor: colors.text, borderColor: colors.text },
  chipText: { ...typography.bodyStrong, color: colors.text },
  chipTextSelected: { color: colors.white },
});
