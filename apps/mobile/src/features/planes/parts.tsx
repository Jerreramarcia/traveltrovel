import {
  borderWidth,
  colors,
  coverGradientFor,
  coverGradientPoints,
  hitSlopTo44,
  Icon,
  type IconName,
  iconSize,
  radius,
  spacing,
  typography,
} from "@app/ui";
import { LinearGradient } from "expo-linear-gradient";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import type { PlanSummary } from "./api";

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

// Miniatura cuadrada del plan (48 en el boceto NecesitasCuentaGratis).
const THUMB = 48;

/** Miniatura del plan: su degradado de portada. */
export function PlanThumb({ plan }: { plan: Pick<PlanSummary, "id"> }) {
  return (
    <View style={styles.thumb}>
      <LinearGradient
        colors={coverGradientFor(plan.id)}
        start={coverGradientPoints.start}
        end={coverGradientPoints.end}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  thumb: { width: THUMB, minHeight: THUMB, borderRadius: radius.input - 2, overflow: "hidden" },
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

// Lo que falta por llegar abajo para pedir más.
const NEAR_END = 200;

/** ¿Está el scroll cerca del final? Para pedir la página siguiente al llegar abajo. */
export function nearEnd(event: {
  nativeEvent: {
    contentOffset: { y: number };
    contentSize: { height: number };
    layoutMeasurement: { height: number };
  };
}): boolean {
  const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
  return contentOffset.y + layoutMeasurement.height >= contentSize.height - NEAR_END;
}
