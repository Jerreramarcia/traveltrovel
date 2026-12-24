import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { CircleIconButton } from "./CircleIconButton";
import { hitSlopTo44 } from "./hitSlop";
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
  opacity,
} from "./tokens";

export type ScreenHeaderProps = {
  title: string;
  onBack?: () => void;
  backLabel: string;
  // El título es texto plano (no cabecera) cuando la pantalla ya tiene su propio título.
  plainTitle?: boolean;
  // `filled` es la acción oscura de cerrar una edición («Listo»); sin `icon` solo lleva texto.
  /** `disabled` la deja apagada; `hint` dice por qué al lector de pantalla. */
  action?: {
    icon?: IconName;
    label: string;
    onPress: () => void;
    filled?: boolean;
    disabled?: boolean;
    hint?: string;
  };
};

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
        <CircleIconButton icon="chevron-left" accessibilityLabel={backLabel} onPress={onBack} />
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
          {...(action.hint === undefined ? {} : { accessibilityHint: action.hint })}
          accessibilityState={{ disabled: action.disabled === true }}
          disabled={action.disabled === true}
          onPress={action.onPress}
          hitSlop={{
            top: hitSlopTo44(controlHeight.compact),
            bottom: hitSlopTo44(controlHeight.compact),
          }}
          style={[
            styles.action,
            action.filled && styles.actionFilled,
            action.disabled === true && styles.actionDisabled,
          ]}
        >
          {action.icon ? (
            <Icon name={action.icon} size={iconSize.action} color={colors.text} />
          ) : null}
          <NativeText style={[styles.actionLabel, action.filled && styles.actionLabelFilled]}>
            {action.label}
          </NativeText>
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
  actionFilled: { backgroundColor: colors.text },
  actionDisabled: { opacity: opacity.disabled },
  actionLabel: { ...typography.labelSmall, color: colors.text },
  actionLabelFilled: { color: colors.white },
});
