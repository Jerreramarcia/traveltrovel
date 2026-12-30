import { useEffect } from "react";
import { StyleSheet, Text, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { Button } from "./Button";
import { colors, controlHeight, radius } from "./tokens";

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

function MountProbe({ onMount }: { onMount: () => void }) {
  useEffect(onMount, [onMount]);
  return null;
}

describe("Button", () => {
  it("no se vuelve a montar al encenderse si quien lo usa pasa el motivo como undefined", async () => {
    const onMount = jest.fn();
    const button = (reason: string | undefined) => (
      <Button
        label="Guardar"
        onPress={() => {}}
        disabled={reason !== undefined}
        disabledReason={reason}
        leading={<MountProbe onMount={onMount} />}
      />
    );
    const view = await render(button("Falta el importe"));
    expect(screen.getByText("Falta el importe")).toBeTruthy();
    await view.rerender(button(undefined));
    expect(screen.queryByText("Falta el importe")).toBeNull();
    await view.rerender(button("Falta el importe"));
    expect(onMount).toHaveBeenCalledTimes(1);
  });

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

  it("reads the hint (why it is disabled) to the screen reader", async () => {
    await render(
      <Button label="Añadir fotos" onPress={() => {}} disabled hint="Necesita conexión" />,
    );
    expect(screen.getByRole("button").props.accessibilityHint).toBe("Necesita conexión");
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

  it("accent es el principal verde, con la letra blanca", async () => {
    await render(<Button label="Añadir" onPress={() => {}} variant="accent" />);
    expect(buttonStyle().backgroundColor).toBe(colors.accent);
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

  it("dark y light son los botones de proveedor: negro y blanco con borde", async () => {
    await render(<Button label="Apple" onPress={() => {}} variant="dark" />);
    expect(buttonStyle().backgroundColor).toBe(colors.black);
    await screen.rerender(<Button label="Google" onPress={() => {}} variant="light" />);
    expect(buttonStyle()).toMatchObject({
      backgroundColor: colors.white,
      borderColor: colors.border,
      borderWidth: 1,
    });
  });

  it("onDark es el botón de borde y letra blancos para fondos oscuros", async () => {
    await render(<Button label="Saltar" onPress={() => {}} variant="onDark" />);
    expect(buttonStyle()).toMatchObject({ borderColor: colors.white, borderWidth: 1.5 });
    expect(
      StyleSheet.flatten(screen.getByText("Saltar").props.style as StyleProp<TextStyle>),
    ).toMatchObject({
      color: colors.white,
    });
  });

  it("compact baja a 40 y amplía la zona táctil hasta 44", async () => {
    await render(<Button label="Reenviar" onPress={() => {}} variant="secondary" size="compact" />);
    expect(buttonStyle().minHeight).toBe(controlHeight.compact);
    const hitSlop = (buttonProps() as unknown as { hitSlop: { top: number; bottom: number } })
      .hitSlop;
    expect(controlHeight.compact + hitSlop.top + hitSlop.bottom).toBeGreaterThanOrEqual(44);
  });

  it("pinta el logotipo de marca antes de la etiqueta", async () => {
    await render(<Button label="Apple" onPress={() => {}} leading={<Text>logo</Text>} />);
    expect(screen.getByText("logo")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Apple" })).toBeTruthy();
  });

  it("expone el testID para las pruebas de extremo a extremo", async () => {
    await render(<Button label="Entrar" onPress={() => {}} testID="login-submit" />);
    expect(screen.getByTestId("login-submit")).toBeTruthy();
  });

  it("apagado, pinta el motivo debajo y lo lee como pista", async () => {
    await render(
      <Button label="Publicar" onPress={() => {}} disabled disabledReason="Faltan las fotos" />,
    );
    expect(screen.getByText("Faltan las fotos")).toBeTruthy();
    expect(screen.getByRole("button").props.accessibilityHint).toBe("Faltan las fotos");
  });

  it("encendido, no pinta el motivo ni lo lee", async () => {
    await render(<Button label="Publicar" onPress={() => {}} disabledReason="Faltan las fotos" />);
    expect(screen.queryByText("Faltan las fotos")).toBeNull();
    expect(screen.getByRole("button").props.accessibilityHint).toBeUndefined();
  });
});
