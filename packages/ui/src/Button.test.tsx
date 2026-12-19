import { StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { Button } from "./Button";
import { colors } from "./tokens";

type ButtonProps = {
  style: StyleProp<ViewStyle>;
  accessibilityState: { disabled: boolean };
};

function buttonProps(): ButtonProps {
  return screen.getByRole("button").props as ButtonProps;
}

function buttonStyle(): ViewStyle {
  return StyleSheet.flatten(buttonProps().style) ?? {};
}

describe("Button", () => {
  it("renders the label", async () => {
    await render(<Button label="Continuar" onPress={() => {}} />);
    expect(screen.getByText("Continuar")).toBeTruthy();
  });

  it("calls onPress when pressed", async () => {
    const onPress = jest.fn();
    await render(<Button label="Continuar" onPress={onPress} />);
    await fireEvent.press(screen.getByRole("button"));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("does not call onPress when disabled and exposes disabled state", async () => {
    const onPress = jest.fn();
    await render(<Button label="Continuar" onPress={onPress} disabled />);
    await fireEvent.press(screen.getByRole("button"));
    expect(onPress).not.toHaveBeenCalled();
    expect(buttonProps().accessibilityState.disabled).toBe(true);
  });

  it("meets touch-target height and radius tokens", async () => {
    await render(<Button label="Continuar" onPress={() => {}} />);
    const style = buttonStyle();
    expect(style.minHeight).toBeGreaterThanOrEqual(44);
    expect(style.borderRadius).toBeGreaterThanOrEqual(14);
    expect(style.borderRadius).toBeLessThanOrEqual(18);
  });

  it("uses the accent background for primary", async () => {
    await render(<Button label="Continuar" onPress={() => {}} variant="primary" />);
    expect(buttonStyle().backgroundColor).toBe(colors.accent);
  });
});
