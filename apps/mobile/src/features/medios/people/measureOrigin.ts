import type { ComponentRef } from "react";
import type { View } from "react-native";

/** Dónde está una vista en la página, en las mismas coordenadas que `pageX`/`pageY` de un toque. */
export function measureOrigin(
  view: ComponentRef<typeof View> | null,
  done: (x: number, y: number) => void,
): void {
  view?.measure((_x, _y, _width, _height, pageX, pageY) => {
    done(pageX, pageY);
  });
}
