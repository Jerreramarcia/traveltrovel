import { spacing, TabBarClearanceProvider } from "@app/ui";
import { fireEvent, render, screen } from "@testing-library/react-native";
import "../../lib/i18n";
import { StateScreen } from "./StateScreen";

describe("StateScreen", () => {
  it("error: una sola cabecera, etiqueta superior y botones de la barra inferior", async () => {
    const retry = jest.fn();
    const home = jest.fn();
    await render(
      <StateScreen
        kind="error"
        primary={{ label: "Reintentar", onPress: retry }}
        secondary={{ label: "Volver al inicio", onPress: home }}
      />,
    );
    expect(screen.getAllByRole("header")).toHaveLength(1);
    expect(screen.getByRole("header").props.children).toBe("Algo ha fallado");
    expect(screen.getByText("Error")).toBeTruthy();
    expect(screen.getByText(/No ha sido culpa tuya/)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Reintentar" }));
    await fireEvent.press(screen.getByRole("button", { name: "Volver al inicio" }));
    expect(retry).toHaveBeenCalledTimes(1);
    expect(home).toHaveBeenCalledTimes(1);
  });

  it("offline y success usan sus textos; title y message los sustituyen", async () => {
    await render(<StateScreen kind="offline" />);
    expect(screen.getByRole("header").props.children).toBe("Sin conexión");
    await screen.rerender(<StateScreen kind="success" title="Guardado" message="Todo en orden" />);
    expect(screen.getByRole("header").props.children).toBe("Guardado");
    expect(screen.getByText("Todo en orden")).toBeTruthy();
    expect(screen.getByText("Listo")).toBeTruthy();
  });

  it("loading no tiene cabecera ni botones y se anuncia como cargando", async () => {
    await render(<StateScreen kind="loading" />);
    expect(screen.queryByRole("header")).toBeNull();
    expect(screen.getByText("Cargando…")).toBeTruthy();
  });

  it("en una pestaña, los botones quedan por encima de la cápsula flotante", async () => {
    await render(
      <TabBarClearanceProvider value={120}>
        <StateScreen kind="error" tabs primary={{ label: "Reintentar", onPress: jest.fn() }} />
      </TabBarClearanceProvider>,
    );
    expect(screen.getByTestId("state-footer")).toHaveStyle({ paddingBottom: 120 - spacing.lg });
  });

  it("fuera de las pestañas, los botones no dejan hueco extra", async () => {
    await render(
      <TabBarClearanceProvider value={120}>
        <StateScreen kind="error" primary={{ label: "Reintentar", onPress: jest.fn() }} />
      </TabBarClearanceProvider>,
    );
    expect(screen.queryByTestId("state-footer")).toBeNull();
  });
});
