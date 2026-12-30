import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";
import { clampPan, Zoomable } from "./Zoomable";

describe("clampPan", () => {
  it("no deja pasar de (aumento - 1) × tamaño / 2 por ningún lado", () => {
    expect(clampPan(500, 2, 300)).toBe(150);
    expect(clampPan(-500, 2, 300)).toBe(-150);
    expect(clampPan(40, 2, 300)).toBe(40);
    expect(clampPan(500, 4, 300)).toBe(450);
  });

  it("sin aumento no se mueve", () => {
    expect(clampPan(80, 1, 300)).toBe(0);
  });
});

describe("Zoomable", () => {
  it("ampliada, arrastrar mucho la deja en el borde", async () => {
    await render(
      <GestureHandlerRootView>
        <Zoomable id="a" zoomed onZoomedChange={jest.fn()}>
          <Text>foto</Text>
        </Zoomable>
      </GestureHandlerRootView>,
    );
    await fireEvent(screen.getByTestId("zoom-area-a"), "layout", {
      nativeEvent: { layout: { width: 300, height: 600 } },
    });
    await act(() => {
      fireGestureHandler(getByGestureTestId("zoom-pan-a"), [
        { translationX: 0, translationY: 0 },
        { translationX: 1000, translationY: -1000 },
        { translationX: 2000, translationY: -2000 },
      ]);
    });
    await screen.rerender(
      <GestureHandlerRootView>
        <Zoomable id="a" zoomed onZoomedChange={jest.fn()}>
          <Text>foto</Text>
        </Zoomable>
      </GestureHandlerRootView>,
    );
    expect(screen.getByTestId("zoom-area-a")).toHaveStyle({
      transform: [{ translateX: 150 }, { translateY: -300 }, { scale: 2 }],
    });
  });
});
