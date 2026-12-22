import { colors } from "@app/ui";
import { StyleSheet, View } from "react-native";

/** Web (solo desarrollo y maqueta): un rectángulo liso en lugar del mapa; el pin lo pinta la pantalla. */
export function PickMap() {
  return <View style={styles.map} />;
}

const styles = StyleSheet.create({
  map: { ...StyleSheet.absoluteFill, backgroundColor: colors.border },
});
