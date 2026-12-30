import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { borderWidth, colors, controlHeight, opacity, radius, spacing, typography } from "./tokens";

export type SegmentedTabsProps<T extends string> = {
  items: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  // "pills": filtro de Mis viajes (boceto 16). "days": días del Timeline (boceto 2), más altos.
  variant?: "pills" | "days";
  // Apagadas (p. ej. sin red); `hint` dice por qué al lector de pantalla.
  disabled?: boolean;
  hint?: string;
};

export function SegmentedTabs<T extends string>({
  items,
  value,
  onChange,
  variant = "pills",
  disabled = false,
  hint,
}: SegmentedTabsProps<T>) {
  const day = variant === "days";
  return (
    <View accessibilityRole="tablist" style={styles.list}>
      {items.map((item) => {
        const selected = item.value === value;
        return (
          <Pressable
            key={item.value}
            accessibilityRole="tab"
            accessibilityState={{ selected, disabled }}
            {...(hint === undefined ? {} : { accessibilityHint: hint })}
            disabled={disabled}
            onPress={() => {
              onChange(item.value);
            }}
            style={[
              styles.tab,
              day ? styles.tabDay : styles.tabPill,
              selected && styles.tabActive,
              disabled && styles.tabDisabled,
            ]}
          >
            <NativeText style={[styles.label, selected && styles.labelActive]}>
              {item.label}
            </NativeText>
          </Pressable>
        );
      })}
    </View>
  );
}

export const styles = StyleSheet.create({
  list: { flexDirection: "row", gap: spacing.sm },
  tab: {
    flexShrink: 0,
    justifyContent: "center",
    backgroundColor: colors.white,
    borderWidth: borderWidth.thin,
    borderColor: colors.border,
  },
  tabPill: {
    minHeight: controlHeight.compact,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.chip,
  },
  tabDay: {
    minHeight: controlHeight.min,
    paddingHorizontal: spacing.lg3,
    borderRadius: radius.chip + spacing.xxs,
  },
  tabDisabled: { opacity: opacity.disabled },
  tabActive: { backgroundColor: colors.text, borderColor: colors.text },
  label: { ...typography.label, color: colors.text },
  labelActive: { color: colors.white },
});
