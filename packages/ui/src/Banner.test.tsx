import { fireEvent, render, screen } from "@testing-library/react-native";
import { Banner } from "./Banner";

describe("Banner", () => {
  it("es una alerta con su texto", async () => {
    await render(<Banner tone="warning" text="Sin conexión" />);
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.getByText("Sin conexión")).toBeTruthy();
  });

  it("la acción es un botón y llama a onPress", async () => {
    const onPress = jest.fn();
    await render(<Banner tone="danger" text="Error" action={{ label: "Reintentar", onPress }} />);
    await fireEvent.press(screen.getByRole("button", { name: "Reintentar" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("sin acción no hay botones", async () => {
    await render(<Banner tone="info" text="Aviso" />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
