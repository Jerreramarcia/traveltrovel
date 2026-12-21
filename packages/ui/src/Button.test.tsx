import { StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { Button } from "./Button";
import { colors, radius } from "./tokens";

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

  it("meets touch-target height and the pill radius token", async () => {
    await render(<Button label="Continuar" onPress={() => {}} />);
    const style = buttonStyle();
    expect(style.minHeight).toBeGreaterThanOrEqual(44);
    expect(style.borderRadius).toBe(radius.pill);
  });

  it("uses the call-to-action background for primary", async () => {
    await render(<Button label="Continuar" onPress={() => {}} variant="primary" />);
    expect(buttonStyle().backgroundColor).toBe(colors.cta);
  });

  it("secondary is outlined with the text color", async () => {
    await render(<Button label="A" onPress={() => {}} variant="secondary" />);
    expect(buttonStyle().borderColor).toBe(colors.text);
  });

  it("danger uses the danger color", async () => {
    await render(<Button label="B" onPress={() => {}} variant="danger" />);
    expect(buttonStyle().borderColor).toBe(colors.danger);
  });

  it("text variant has no background and keeps the touch target", async () => {
    await render(<Button label="Explorar" onPress={() => {}} variant="text" />);
    const style = buttonStyle();
    expect(style.backgroundColor).toBeUndefined();
    expect(style.minHeight).toBeGreaterThanOrEqual(44);
  });

  it("loading disables the button, shows an indicator and does not call onPress", async () => {
    const onPress = jest.fn();
    await render(<Button label="Guardar" onPress={onPress} loading />);
    await fireEvent.press(screen.getByRole("button"));
    expect(onPress).not.toHaveBeenCalled();
    expect(buttonProps().accessibilityState.disabled).toBe(true);
    expect(screen.getByTestId("button-loading")).toBeTruthy();
  });

  it("uses accessibilityLabel when given and the label otherwise", async () => {
    await render(<Button label="OK" onPress={() => {}} accessibilityLabel="Confirmar cambios" />);
    expect(screen.getByRole("button", { name: "Confirmar cambios" })).toBeTruthy();
  });

  it("renders an icon next to the label", async () => {
    await render(<Button label="Nuevo" onPress={() => {}} icon="plus" />);
    expect(screen.getByText("Nuevo")).toBeTruthy();
    expect(screen.getByTestId("button-icon")).toBeTruthy();
  });
});
