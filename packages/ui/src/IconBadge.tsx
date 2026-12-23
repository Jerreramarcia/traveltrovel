import { StyleSheet, View } from "react-native";
import { Icon } from "./Icon";
import type { IconName } from "./icons";
import { colors, iconSize, stateBadge } from "./tokens";

export type IconBadgeProps = {
  icon: IconName;
  testID?: string;
  tone?: "accent" | "danger" | "neutral" | "warning";
};

const tones = {
  accent: { background: colors.accentLight, icon: colors.accent },
  danger: { background: colors.dangerLight, icon: colors.danger },
  neutral: { background: colors.border, icon: colors.textSecondary },
  warning: { background: colors.warningLight, icon: colors.warning },
} as const;

// Círculo de 72 con un icono de 34: el de las pantallas de estado y de «Revisa tu correo».
export function IconBadge({ icon, tone = "accent", testID }: IconBadgeProps) {
  const palette = tones[tone];
  return (
    <View testID={testID} style={[styles.badge, { backgroundColor: palette.background }]}>
      <Icon name={icon} size={iconSize.state} color={palette.icon} />
    </View>
  );
}

export const styles = StyleSheet.create({
  badge: {
    width: stateBadge.size,
    minHeight: stateBadge.size,
    borderRadius: stateBadge.radius,
    alignItems: "center",
    justifyContent: "center",
  },
});
