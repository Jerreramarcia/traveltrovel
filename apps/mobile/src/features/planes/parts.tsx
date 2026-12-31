import { coverGradientFor, coverGradientPoints, radius } from "@app/ui";
import { LinearGradient } from "expo-linear-gradient";
import { StyleSheet, View } from "react-native";
import type { PlanSummary } from "./api";

// La ficha de filtro vive en `src/ui`: la usan también las piezas de `medios`.
export { FilterChip, type FilterChipProps } from "../../ui";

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
