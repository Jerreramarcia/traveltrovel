import { ActivityIndicator, Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { Icon } from "./Icon";
import type { IconName } from "./icons";
import {
  borderWidth,
  colors,
  controlHeight,
  iconSize,
  radius,
  spacing,
  typography,
} from "./tokens";

export type ButtonProps = {
  label: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "danger" | "text";
  icon?: IconName;
  disabled?: boolean;
  loading?: boolean;
  accessibilityLabel?: string;
};

const labelColor = {
  primary: colors.white,
  secondary: colors.text,
  danger: colors.danger,
  text: colors.accent,
} as const;

export function Button({
  label,
  onPress,
  variant = "primary",
  icon,
  disabled = false,
  loading = false,
  accessibilityLabel,
}: ButtonProps) {
  const inactive = disabled || loading;
  const color = labelColor[variant];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      style={[styles.base, styles[variant], disabled && styles.disabled]}
    >
      {loading ? (
        <ActivityIndicator testID="button-loading" color={color} />
      ) : (
        <View style={styles.content}>
          {icon ? (
            <View testID="button-icon">
              <Icon
                name={icon}
                size={variant === "text" ? iconSize.text : iconSize.row}
                color={color}
              />
            </View>
          ) : null}
          <NativeText
            style={[variant === "text" ? styles.labelText : styles.label, { color }]}
            numberOfLines={2}
          >
            {label}
          </NativeText>
        </View>
      )}
    </Pressable>
  );
}

export const styles = StyleSheet.create({
  base: {
    minHeight: controlHeight.default,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg2,
    alignItems: "center",
    justifyContent: "center",
  },
  primary: { backgroundColor: colors.cta },
  secondary: { borderColor: colors.text, borderWidth: borderWidth.strong },
  danger: { borderColor: colors.danger, borderWidth: borderWidth.strong },
  text: { minHeight: controlHeight.min },
  disabled: { opacity: 0.5 },
  content: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
  },
  label: { ...typography.bodyStrong, textAlign: "center", flexShrink: 1 },
  labelText: { ...typography.label, textAlign: "center", flexShrink: 1 },
});
