import { StyleSheet, Text as NativeText, View } from "react-native";
import { Button } from "./Button";
import { Icon } from "./Icon";
import type { IconName } from "./icons";
import { borderWidth, colors, iconSize, spacing, stateBadge, typography } from "./tokens";

export type StateViewProps = {
  icon: IconName;
  tone?: "accent" | "danger" | "neutral";
  title: string;
  body?: string;
  primary?: { label: string; onPress: () => void };
  secondary?: { label: string; onPress: () => void };
};

const tones = {
  accent: { background: colors.accentLight, icon: colors.accent },
  danger: { background: colors.dangerLight, icon: colors.danger },
  neutral: { background: colors.border, icon: colors.textSecondary },
} as const;

export function StateView({
  icon,
  tone = "accent",
  title,
  body,
  primary,
  secondary,
}: StateViewProps) {
  const palette = tones[tone];
  return (
    <View style={styles.container}>
      <View style={styles.content}>
        <View style={[styles.badge, { backgroundColor: palette.background }]}>
          <Icon name={icon} size={iconSize.state} color={palette.icon} />
        </View>
        <NativeText accessibilityRole="header" style={styles.title}>
          {title}
        </NativeText>
        {body ? <NativeText style={styles.body}>{body}</NativeText> : null}
      </View>
      {primary || secondary ? (
        <View style={styles.actions}>
          {primary ? (
            <Button label={primary.label} onPress={primary.onPress} variant="primary" />
          ) : null}
          {secondary ? (
            <Button label={secondary.label} onPress={secondary.onPress} variant="secondary" />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

export const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.lg3,
  },
  badge: {
    width: stateBadge.size,
    minHeight: stateBadge.size,
    borderRadius: stateBadge.radius,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.lg2,
  },
  title: { ...typography.title, color: colors.text, textAlign: "center", marginBottom: spacing.sm },
  body: { ...typography.bodyText, color: colors.textBody, textAlign: "center" },
  actions: {
    backgroundColor: colors.white,
    borderTopColor: colors.border,
    borderTopWidth: borderWidth.thin,
    paddingTop: spacing.md,
    paddingHorizontal: spacing.lg3,
    paddingBottom: spacing.lg,
    gap: spacing.sm,
  },
});
