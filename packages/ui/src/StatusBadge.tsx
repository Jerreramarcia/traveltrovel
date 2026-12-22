import { StyleSheet, Text as NativeText, View } from "react-native";
import { colors, radius, spacing, typography } from "./tokens";

export type StatusTone = "accent" | "neutral" | "muted" | "warning" | "danger";

export type StatusBadgeProps = {
  label: string;
  tone: StatusTone;
};

export function StatusBadge({ label, tone }: StatusBadgeProps) {
  return (
    <View style={[styles.badge, styles[tone]]}>
      <NativeText numberOfLines={1} style={[styles.label, styles[`${tone}Text`]]}>
        {label}
      </NativeText>
    </View>
  );
}

export const styles = StyleSheet.create({
  badge: {
    alignSelf: "flex-start",
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm2,
    paddingVertical: spacing.xs,
  },
  label: { ...typography.captionStrong },
  accent: { backgroundColor: colors.accentLight },
  accentText: { color: colors.accent },
  neutral: { backgroundColor: colors.neutralLight },
  neutralText: { color: colors.text },
  muted: { backgroundColor: colors.neutralLight },
  mutedText: { color: colors.textSecondary },
  warning: { backgroundColor: colors.warningLight },
  warningText: { color: colors.warning },
  danger: { backgroundColor: colors.dangerLight },
  dangerText: { color: colors.danger },
});
