import { Blur, Canvas, Group, Image, Skia, useImage } from "@shopify/react-native-skia";
import { useMemo } from "react";
import type { Circle } from "./blurShapes";

export type BlurCanvasProps = {
  uri: string;
  width: number;
  height: number;
  /** En puntos del lienzo. */
  circles: Circle[];
  sigma: number;
};

/** La foto con los círculos difuminados, tal como quedará. */
export function BlurCanvas({ uri, width, height, circles, sigma }: BlurCanvasProps) {
  const image = useImage(uri);
  const clip = useMemo(() => {
    const builder = Skia.PathBuilder.Make();
    for (const circle of circles) builder.addCircle(circle.x, circle.y, circle.radius);
    return builder.build();
  }, [circles]);
  if (image === null) return null;
  return (
    <Canvas style={{ width, height }}>
      <Image image={image} x={0} y={0} width={width} height={height} fit="fill" />
      <Group clip={clip}>
        <Image image={image} x={0} y={0} width={width} height={height} fit="fill">
          <Blur blur={sigma} mode="clamp" />
        </Image>
      </Group>
    </Canvas>
  );
}
