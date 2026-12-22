import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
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

export type ScreenHeaderProps = {
  title: string;
  onBack?: () => void;
  backLabel: string;
  // El título es texto plano (no cabecera) cuando la pantalla ya tiene su propio título.
  plainTitle?: boolean;
  action?: { icon: IconName; label: string; onPress: () => void };
};

// Zona táctil extra de la acción compacta (40) hasta los 44 mínimos.
const actionHitSlop = (controlHeight.min - controlHeight.compact) / 2;

export function ScreenHeader({
  title,
  onBack,
  backLabel,
  action,
  plainTitle = false,
}: ScreenHeaderProps) {
  return (
    <View style={styles.row}>
      {onBack ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={backLabel}
          onPress={onBack}
          style={styles.back}
        >
          <Icon name="chevron-left" size={iconSize.back} color={colors.text} />
        </Pressable>
      ) : null}
      {/* Sin título (solo el círculo de volver) no hay cabecera vacía para el lector de pantalla;
          el hueco se mantiene para que la fila no cambie. */}
      {title ? (
        <NativeText
          {...(plainTitle ? {} : { accessibilityRole: "header" as const })}
          numberOfLines={1}
          style={styles.title}
        >
          {title}
        </NativeText>
      ) : (
        <View style={styles.spacer} />
      )}
      {action ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={action.label}
          onPress={action.onPress}
          hitSlop={{ top: actionHitSlop, bottom: actionHitSlop }}
          style={styles.action}
        >
          <Icon name={action.icon} size={iconSize.action} color={colors.text} />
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
    gap: spacing.md,
    marginBottom: spacing.md2,
  },
  back: {
    width: controlHeight.min,
    minHeight: controlHeight.min,
    borderRadius: controlHeight.min / 2,
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderWidth: borderWidth.thin,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { ...typography.caption, flex: 1, color: colors.textSecondary },
  spacer: { flex: 1 },
  action: {
    minHeight: controlHeight.compact,
    paddingHorizontal: spacing.md2,
    borderRadius: radius.chip,
    borderColor: colors.text,
    borderWidth: borderWidth.strong,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs2,
  },
  actionLabel: { ...typography.labelSmall, color: colors.text },
});
