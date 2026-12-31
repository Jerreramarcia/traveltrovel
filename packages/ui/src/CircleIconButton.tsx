import { Pressable, StyleSheet } from "react-native";
import { hitSlopTo44 } from "./hitSlop";
import { Icon } from "./Icon";
import type { IconName } from "./icons";
import { borderWidth, colors, controlHeight, iconSize, opacity } from "./tokens";

export type CircleIconButtonProps = {
  icon: IconName;
  accessibilityLabel: string;
  onPress: () => void;
  // Diámetro del círculo; por defecto 44. Por debajo de 44 amplía la zona táctil con hitSlop.
  size?: number;
  // `surface` es el círculo blanco con borde sobre el fondo de la pantalla; `onDark` es el
  // blanco sin borde, para ir sobre una portada o una tarjeta blanca.
  variant?: "surface" | "onDark";
  disabled?: boolean;
  // Sin zona táctil extra: cuando la zona vecina no puede solaparse (calendario).
  noHitSlop?: boolean;
  // Tamaño del glifo; por defecto el de «volver» (22).
  glyphSize?: number;
  testID?: string;
  // Relleno del glifo (el marcador de un plan ya guardado).
  fill?: string;
  // Si abre algo desplegable (un menú): el lector de pantalla dice si está abierto.
  expanded?: boolean;
};

export function CircleIconButton({
  icon,
  accessibilityLabel,
  onPress,
  size = controlHeight.min,
  variant = "surface",
  disabled = false,
  noHitSlop = false,
  glyphSize = iconSize.back,
  testID,
  fill,
  expanded,
}: CircleIconButtonProps) {
  const slop = noHitSlop ? 0 : hitSlopTo44(size);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={expanded === undefined ? { disabled } : { disabled, expanded }}
      {...(testID === undefined ? {} : { testID })}
      disabled={disabled}
      onPress={onPress}
      {...(slop === 0 ? {} : { hitSlop: { top: slop, bottom: slop, left: slop, right: slop } })}
      style={[
        styles.base,
        { width: size, minHeight: size, borderRadius: size / 2 },
        variant === "surface" && styles.surface,
        disabled && styles.disabled,
      ]}
    >
      <Icon
        name={icon}
        size={glyphSize}
        color={colors.text}
        {...(fill === undefined ? {} : { fill })}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { backgroundColor: colors.white, alignItems: "center", justifyContent: "center" },
  surface: { borderColor: colors.border, borderWidth: borderWidth.thin },
  disabled: { opacity: opacity.disabled },
});
