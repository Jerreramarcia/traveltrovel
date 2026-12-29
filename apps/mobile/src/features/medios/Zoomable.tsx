import { type ReactNode, useEffect } from "react";
import { StyleSheet } from "react-native";
import {
  GestureDetector,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
  useTapGesture,
} from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";

/** Aumento del doble toque y del botón «Ampliar», y tope del pellizco. */
const ZOOMED = 2;
const MAX = 4;
/** Por debajo de esto, al soltar el pellizco se vuelve al tamaño normal. */
const MIN_KEPT = 1.1;

/**
 * Amplía su contenido con pellizco o doble toque y, ampliado, deja arrastrarlo. `zoomed` lo lleva
 * quien lo pinta: así el botón «Ampliar» hace lo mismo y sin ampliar se sigue deslizando de medio.
 */
export function Zoomable({
  id,
  zoomed,
  onZoomedChange,
  children,
}: {
  id: string;
  zoomed: boolean;
  onZoomedChange: (zoomed: boolean) => void;
  children: ReactNode;
}) {
  const scale = useSharedValue(1);
  const base = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  useEffect(() => {
    if (!zoomed) {
      scale.set(1);
      x.set(0);
      y.set(0);
    } else if (scale.get() <= 1) {
      scale.set(ZOOMED);
    }
  }, [zoomed, scale, x, y]);

  // Los gestos corren en JS (cambian el estado de React): sin el enganche de reanimated.
  const doubleTap = useTapGesture({
    testID: `zoom-double-tap-${id}`,
    numberOfTaps: 2,
    runOnJS: true,
    disableReanimated: true,
    onActivate: () => {
      onZoomedChange(!zoomed);
    },
  });
  const pinch = usePinchGesture({
    testID: `zoom-pinch-${id}`,
    runOnJS: true,
    disableReanimated: true,
    onActivate: () => {
      base.set(scale.get());
    },
    onUpdate: (event) => {
      scale.set(Math.min(MAX, Math.max(1, base.get() * event.scale)));
    },
    onDeactivate: () => {
      const kept = scale.get() >= MIN_KEPT;
      if (!kept) scale.set(1);
      onZoomedChange(kept);
    },
  });
  const pan = usePanGesture({
    enabled: zoomed,
    runOnJS: true,
    disableReanimated: true,
    onUpdate: (event) => {
      x.set(x.get() + event.changeX);
      y.set(y.get() + event.changeY);
    },
  });
  const gesture = useSimultaneousGestures(doubleTap, pinch, pan);
  const animated = useAnimatedStyle(() => ({
    transform: [{ translateX: x.get() }, { translateY: y.get() }, { scale: scale.get() }],
  }));
  return (
    <GestureDetector gesture={gesture}>
      <Animated.View style={[styles.fill, animated]}>{children}</Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
