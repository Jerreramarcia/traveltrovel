import { fireEvent, render, screen } from "@testing-library/react-native";
import { Toast } from "./Toast";

describe("Toast", () => {
  it("pinta el mensaje y la acción, y la acción llama a onPress", async () => {
    const onPress = jest.fn();
    await render(<Toast message="Añadida al día 2" action={{ label: "Ver", onPress }} />);
    expect(screen.getByText("Añadida al día 2")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Ver" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("sin acción no pinta ningún botón", async () => {
    await render(<Toast message="Guardado" />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
