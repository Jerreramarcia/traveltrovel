import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { Icon } from "./Icon";
import type { IconName } from "./icons";
import { colors, controlHeight, iconSize, radius, spacing, typography } from "./tokens";

export type BannerProps = {
  tone: "info" | "warning" | "danger";
  text: string;
  action?: { label: string; onPress: () => void };
};

const tones: Record<BannerProps["tone"], { background: string; color: string; icon: IconName }> = {
  info: { background: colors.accentLight, color: colors.accentDark, icon: "bell" },
  warning: { background: colors.warningLight, color: colors.warning, icon: "alert-triangle" },
  danger: { background: colors.dangerLight, color: colors.danger, icon: "alert-triangle" },
};

export function Banner({ tone, text, action }: BannerProps) {
  const palette = tones[tone];
  return (
    <View style={[styles.banner, { backgroundColor: palette.background }]}>
      <Icon name={palette.icon} size={iconSize.row} color={palette.color} />
      <View style={styles.body}>
        <NativeText accessibilityRole="alert" style={[styles.text, { color: palette.color }]}>
          {text}
        </NativeText>
        {action ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={action.label}
            onPress={action.onPress}
            style={styles.action}
          >
            <NativeText style={[styles.actionLabel, { color: palette.color }]}>
              {action.label}
            </NativeText>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

export const styles = StyleSheet.create({
  banner: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm2,
    borderRadius: radius.sm,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md2,
  },
  body: { flex: 1 },
  text: typography.bodySmall,
  action: { minHeight: controlHeight.min, justifyContent: "center" },
  actionLabel: { ...typography.labelSmall, textDecorationLine: "underline" },
});
