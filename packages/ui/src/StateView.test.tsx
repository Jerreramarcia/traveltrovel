import { fireEvent, render, screen } from "@testing-library/react-native";
import { StateView } from "./StateView";

describe("StateView", () => {
  it("el título es una cabecera y pinta el cuerpo", async () => {
    await render(<StateView icon="check" title="¡Hecho!" body="Guardado" />);
    expect(screen.getByRole("header", { name: "¡Hecho!" })).toBeTruthy();
    expect(screen.getByText("Guardado")).toBeTruthy();
  });

  it("las acciones son botones y llaman a su onPress", async () => {
    const primary = jest.fn();
    const secondary = jest.fn();
    await render(
      <StateView
        icon="alert-triangle"
        tone="danger"
        title="Algo ha fallado"
        primary={{ label: "Reintentar", onPress: primary }}
        secondary={{ label: "Volver al inicio", onPress: secondary }}
      />,
    );
    await fireEvent.press(screen.getByRole("button", { name: "Reintentar" }));
    await fireEvent.press(screen.getByRole("button", { name: "Volver al inicio" }));
    expect(primary).toHaveBeenCalledTimes(1);
    expect(secondary).toHaveBeenCalledTimes(1);
  });

  it("sin acciones no hay botones", async () => {
    await render(<StateView icon="compass" tone="neutral" title="Nada por aquí" />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
