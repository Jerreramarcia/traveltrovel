import { colors } from "@app/ui";
import { Image } from "expo-image";
import { StyleSheet, View } from "react-native";
import type { BlurCanvasProps } from "./BlurCanvas";

/** En web (maqueta) no hay lienzo de Skia: la foto y los círculos velados. */
export function BlurCanvas({ uri, width, height, circles }: BlurCanvasProps) {
  return (
    <View style={[styles.canvas, { width, height }]}>
      <Image source={{ uri }} contentFit="cover" style={StyleSheet.absoluteFill} />
      {circles.map((circle, index) => (
        <View
          key={index}
          style={[
            styles.circle,
            {
              left: circle.x - circle.radius,
              top: circle.y - circle.radius,
              width: circle.radius * 2,
              height: circle.radius * 2,
              borderRadius: circle.radius,
            },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  canvas: { overflow: "hidden", backgroundColor: colors.neutralLight },
  circle: { position: "absolute", backgroundColor: "rgba(255,255,255,0.55)" },
});
