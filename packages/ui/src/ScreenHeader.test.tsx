import { fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { ScreenHeader } from "./ScreenHeader";

describe("ScreenHeader", () => {
  it("el título es una cabecera", async () => {
    await render(<ScreenHeader title="Ajustes" backLabel="Volver" />);
    expect(screen.getByRole("header", { name: "Ajustes" })).toBeTruthy();
  });

  it("atrás es un botón con la etiqueta de backLabel y llama a onBack", async () => {
    const onBack = jest.fn();
    await render(<ScreenHeader title="Ajustes" backLabel="Volver" onBack={onBack} />);
    await fireEvent.press(screen.getByRole("button", { name: "Volver" }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("sin onBack no pinta el botón atrás", async () => {
    await render(<ScreenHeader title="Ajustes" backLabel="Volver" />);
    expect(screen.queryByRole("button", { name: "Volver" })).toBeNull();
  });

  it("la acción es un botón con su etiqueta y llama a onPress", async () => {
    const onPress = jest.fn();
    await render(
      <ScreenHeader
        title="Ficha"
        backLabel="Volver"
        action={{ icon: "pencil", label: "Editar", onPress }}
      />,
    );
    await fireEvent.press(screen.getByRole("button", { name: "Editar" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("una acción desactivada no responde y dice por qué", async () => {
    const onPress = jest.fn();
    await render(
      <ScreenHeader
        title="Ficha"
        backLabel="Volver"
        action={{ label: "Editar", onPress, disabled: true, hint: "Necesita conexión" }}
      />,
    );
    const action = screen.getByRole("button", { name: "Editar" });
    expect(action.props.accessibilityState).toMatchObject({ disabled: true });
    expect(action.props.accessibilityHint).toBe("Necesita conexión");
    await fireEvent.press(action);
    expect(onPress).not.toHaveBeenCalled();
  });

  it("con el título vacío no expone ninguna cabecera", async () => {
    await render(<ScreenHeader title="" backLabel="Volver" onBack={jest.fn()} />);
    expect(screen.queryByRole("header")).toBeNull();
    expect(screen.getByRole("button", { name: "Volver" })).toBeTruthy();
  });

  it("con plainTitle el título se ve pero no es cabecera", async () => {
    await render(<ScreenHeader title="Ajustes" backLabel="Volver" plainTitle />);
    expect(screen.getByText("Ajustes")).toBeTruthy();
    expect(screen.queryByRole("header")).toBeNull();
  });

  it("recorta un título largo a una línea", async () => {
    await render(<ScreenHeader title={"x".repeat(80)} backLabel="Volver" />);
    expect(screen.getByText("x".repeat(80)).props.numberOfLines).toBe(1);
  });

  it("la acción rellena no lleva icono y se pinta oscura", async () => {
    const onPress = jest.fn();
    await render(
      <ScreenHeader
        title="Mi itinerario"
        backLabel="Volver"
        action={{ label: "Listo", onPress, filled: true }}
      />,
    );
    const done = screen.getByRole("button", { name: "Listo" });
    const style = (node: ReturnType<typeof screen.getByRole>) =>
      StyleSheet.flatten(node.props.style) as Record<string, unknown>;
    expect(style(done).backgroundColor).toBe("#10231F");
    expect(style(screen.getByText("Listo")).color).toBe("#FFFFFF");
    await fireEvent.press(done);
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
