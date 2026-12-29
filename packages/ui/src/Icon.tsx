import { View } from "react-native";
import Svg, { Circle, Line, Path, Polygon, Polyline, Rect } from "react-native-svg";
import { type IconName, type IconShape, icons } from "./icons";
import { colors } from "./tokens";

export type IconProps = {
  name: IconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
  /** Relleno de las formas (el triángulo de «reproducir» va relleno); sin él, solo trazo. */
  fill?: string;
};

function renderShape(shape: IconShape, key: number) {
  switch (shape.type) {
    case "path":
      return <Path key={key} d={shape.d} />;
    case "circle":
      return <Circle key={key} cx={shape.cx} cy={shape.cy} r={shape.r} />;
    case "rect":
      // `x`/`y` de Rect son atributos SVG, no los `x`/`y` obsoletos de las vistas.
      /* eslint-disable @typescript-eslint/no-deprecated */
      return (
        <Rect
          key={key}
          x={shape.x}
          y={shape.y}
          width={shape.width}
          height={shape.height}
          rx={shape.rx}
        />
      );
    /* eslint-enable @typescript-eslint/no-deprecated */
    case "line":
      return <Line key={key} x1={shape.x1} y1={shape.y1} x2={shape.x2} y2={shape.y2} />;
    case "polyline":
      return <Polyline key={key} points={shape.points} />;
    case "polygon":
      return <Polygon key={key} points={shape.points} />;
  }
}

// Decorativo: se oculta a la accesibilidad desde un View (en web, `importantForAccessibility` en el
// Svg llegaría al DOM como atributo desconocido). La etiqueta vive en el control que lo contiene.
export function Icon({
  name,
  size = 24,
  color = colors.text,
  strokeWidth = 1.8,
  fill = "none",
}: IconProps) {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill={fill}
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {icons[name].map(renderShape)}
      </Svg>
    </View>
  );
}
