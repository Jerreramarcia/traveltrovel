import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text as NativeText, View } from "react-native";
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

export type ButtonProps = {
  label: string;
  onPress: () => void;
  // `onDark` es el botón de borde y letra blancos sobre fondo oscuro («Saltar» en «Hoy»);
  // `dark` y `light` son los botones de proveedor del acceso (Apple, Google); `compact` son las
  // acciones secundarias de 40 («Reenviar código»), con la zona táctil ampliada a 44. `accent` es
  // el principal verde de algunos bocetos («Añadir a Luis al viaje»).
  variant?:
    "primary" | "accent" | "secondary" | "danger" | "text" | "dark" | "ink" | "light" | "onDark";
  size?: "default" | "compact";
  icon?: IconName;
  // Logotipo de marca a la izquierda de la etiqueta (no es un icono de línea).
  leading?: ReactNode;
  disabled?: boolean;
  loading?: boolean;
  accessibilityLabel?: string;
  // Lo que lee el lector de pantalla además de la etiqueta (por qué está desactivado).
  hint?: string;
  // Identificador para las pruebas de extremo a extremo (Maestro) cuando la etiqueta se repite.
  testID?: string;
};

const labelColor = {
  primary: colors.white,
  accent: colors.white,
  secondary: colors.text,
  danger: colors.danger,
  text: colors.accent,
  dark: colors.white,
  ink: colors.white,
  light: colors.text,
  onDark: colors.white,
} as const;

export function Button({
  label,
  onPress,
  variant = "primary",
  size = "default",
  icon,
  leading,
  disabled = false,
  loading = false,
  accessibilityLabel,
  hint,
  testID,
}: ButtonProps) {
  const inactive = disabled || loading;
  const color = labelColor[variant];
  const compact = size === "compact";
  // La acción compacta (40) amplía su zona táctil hasta los 44 mínimos.
  const compactSlop = hitSlopTo44(controlHeight.compact);
  return (
    <Pressable
      accessibilityRole="button"
      {...(testID === undefined ? {} : { testID })}
      accessibilityLabel={accessibilityLabel ?? label}
      {...(hint === undefined ? {} : { accessibilityHint: hint })}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      hitSlop={compact ? { top: compactSlop, bottom: compactSlop } : undefined}
      style={[styles.base, styles[variant], compact && styles.compact, disabled && styles.disabled]}
    >
      {loading ? (
        <ActivityIndicator testID="button-loading" color={color} />
      ) : (
        <View style={styles.content}>
          {leading}
          {icon ? (
            <View testID="button-icon">
              <Icon
                name={icon}
                size={compact ? iconSize.action : variant === "text" ? iconSize.text : iconSize.row}
                color={color}
              />
            </View>
          ) : null}
          <NativeText
            style={[variant === "text" || compact ? styles.labelText : styles.label, { color }]}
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
  accent: { backgroundColor: colors.accent },
  secondary: { borderColor: colors.text, borderWidth: borderWidth.strong },
  danger: { borderColor: colors.danger, borderWidth: borderWidth.strong },
  text: { minHeight: controlHeight.min },
  dark: { backgroundColor: colors.black },
  // Botón oscuro del color del texto («Quitar filtros» de Sin resultados).
  ink: { backgroundColor: colors.text },
  onDark: { borderColor: colors.white, borderWidth: borderWidth.strong },
  light: {
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderWidth: borderWidth.thin,
  },
  compact: { minHeight: controlHeight.compact, paddingHorizontal: spacing.md2 },
  disabled: { opacity: opacity.disabled },
  content: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
  },
  label: { ...typography.bodyStrong, textAlign: "center", flexShrink: 1 },
  labelText: { ...typography.label, textAlign: "center", flexShrink: 1 },
});
