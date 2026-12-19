import { Pressable, StyleSheet, Text as NativeText } from "react-native";
import { colors, controlHeight, fonts, radius, spacing } from "./tokens";

export type ButtonProps = {
  label: string;
  onPress: () => void;
  variant?: "primary" | "secondary";
  disabled?: boolean;
};

export function Button({ label, onPress, variant = "primary", disabled = false }: ButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.base, styles[variant], disabled && styles.disabled]}
    >
      <NativeText
        style={[styles.label, variant === "primary" ? styles.labelPrimary : styles.labelSecondary]}
      >
        {label}
      </NativeText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: controlHeight.default,
    borderRadius: radius.md,
    paddingHorizontal: spacing.xl,
    alignItems: "center",
    justifyContent: "center",
  },
  primary: { backgroundColor: colors.accent },
  secondary: { backgroundColor: colors.accentLight, borderColor: colors.border, borderWidth: 1 },
  disabled: { opacity: 0.5 },
  label: { fontFamily: fonts.body, fontSize: 16, fontWeight: "600" },
  labelPrimary: { color: "#FFFFFF" },
  labelSecondary: { color: colors.accent },
});
