import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { hitSlopTo44 } from "./hitSlop";
import { Icon } from "./Icon";
import type { IconName } from "./icons";
import { colors, controlHeight, iconSize, radius, spacing, typography } from "./tokens";

export type LargeTitleProps = {
  title: string;
  action?: { label: string; icon?: IconName; onPress: () => void };
};

// Zona táctil extra de la acción compacta (40) hasta los 44 mínimos.
const actionHitSlop = hitSlopTo44(controlHeight.compact);

export function LargeTitle({ title, action }: LargeTitleProps) {
  return (
    <View style={styles.row}>
      <NativeText accessibilityRole="header" style={styles.title}>
        {title}
      </NativeText>
      {action ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={action.label}
          onPress={action.onPress}
          hitSlop={{ top: actionHitSlop, bottom: actionHitSlop }}
          style={styles.action}
        >
          {action.icon ? (
            <Icon name={action.icon} size={iconSize.action} color={colors.white} />
          ) : null}
          <NativeText style={styles.actionLabel}>{action.label}</NativeText>
        </Pressable>
      ) : null}
    </View>
  );
}

export const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    marginBottom: spacing.md,
  },
  title: { ...typography.largeTitle, flexShrink: 1, color: colors.text },
  action: {
    minHeight: controlHeight.compact,
    paddingHorizontal: spacing.md2,
    borderRadius: radius.chip,
    backgroundColor: colors.cta,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs2,
  },
  actionLabel: { ...typography.labelSmall, color: colors.white },
});
