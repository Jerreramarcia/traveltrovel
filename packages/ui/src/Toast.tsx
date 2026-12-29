import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { colors, controlHeight, radius, shadows, spacing, typography } from "./tokens";

export type ToastProps = {
  message: string;
  action?: { label: string; onPress: () => void };
};

// El aspecto del aviso breve (boceto PlanUsar). Cuándo sale y cuándo se va lo decide quien lo pinta.
export function Toast({ message, action }: ToastProps) {
  return (
    <View accessibilityLiveRegion="polite" style={styles.toast}>
      <NativeText style={styles.message}>{message}</NativeText>
      {action ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={action.label}
          onPress={action.onPress}
          style={styles.action}
        >
          <NativeText style={styles.actionLabel}>{action.label}</NativeText>
        </Pressable>
      ) : null}
    </View>
  );
}

export const styles = StyleSheet.create({
  toast: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm2,
    minHeight: controlHeight.default,
    borderRadius: radius.sm,
    backgroundColor: colors.text,
    paddingVertical: spacing.xxs,
    paddingLeft: spacing.lg,
    paddingRight: spacing.sm,
    ...shadows.raised,
  },
  message: { ...typography.secondary, flex: 1, color: colors.white },
  action: {
    minWidth: controlHeight.min,
    minHeight: controlHeight.min,
    alignItems: "center",
    justifyContent: "center",
  },
  actionLabel: { ...typography.label, color: colors.onDarkAccent },
});
