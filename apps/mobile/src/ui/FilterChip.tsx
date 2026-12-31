import {
  borderWidth,
  colors,
  hitSlopTo44,
  Icon,
  type IconName,
  iconSize,
  radius,
  spacing,
  typography,
} from "@app/ui";
import { Pressable, StyleSheet, Text as NativeText } from "react-native";

// Alto de las fichas de filtro: 40 en las filas de Descubrir y Buscar (con la zona táctil
// ampliada a 44) y 44 en la pantalla de Filtros.
const CHIP_COMPACT = 40;
const CHIP_TALL = 44;

export type FilterChipProps = {
  label: string;
  /** Marcada: fondo oscuro con letra blanca. */
  selected?: boolean;
  onPress: () => void;
  icon?: IconName;
  /** `tall`: las de la pantalla de Filtros (44). */
  size?: "compact" | "tall";
  accessibilityLabel?: string;
  testID?: string;
  /** Una de varias opciones (se anuncia como botón de radio). */
  radio?: boolean;
};

/** Ficha redonda de filtro («Todos», «3 días», «Gastronomía»): blanca con borde, o oscura si está marcada. */
export function FilterChip({
  label,
  selected = false,
  onPress,
  icon,
  size = "compact",
  accessibilityLabel,
  testID,
  radio = false,
}: FilterChipProps) {
  const tall = size === "tall";
  const slop = tall ? 0 : hitSlopTo44(CHIP_COMPACT);
  return (
    <Pressable
      accessibilityRole={radio ? "radio" : "button"}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={radio ? { selected, checked: selected } : { selected }}
      {...(testID === undefined ? {} : { testID })}
      onPress={onPress}
      {...(slop === 0 ? {} : { hitSlop: { top: slop, bottom: slop } })}
      style={[styles.chip, tall && styles.tall, selected ? styles.selected : styles.idle]}
    >
      {icon ? (
        <Icon name={icon} size={iconSize.action} color={selected ? colors.white : colors.text} />
      ) : null}
      <NativeText style={[styles.label, selected && styles.labelSelected]}>{label}</NativeText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    minHeight: CHIP_COMPACT,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.chip,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs2,
  },
  tall: { minHeight: CHIP_TALL, borderRadius: CHIP_TALL / 2 },
  idle: {
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderWidth: borderWidth.thin,
  },
  selected: { backgroundColor: colors.text },
  label: { ...typography.label, color: colors.text },
  labelSelected: { color: colors.white },
});
