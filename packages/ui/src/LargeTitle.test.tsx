import { fireEvent, render, screen } from "@testing-library/react-native";
import { LargeTitle } from "./LargeTitle";

describe("LargeTitle", () => {
  it("el título es una cabecera", async () => {
    await render(<LargeTitle title="Mis viajes" />);
    expect(screen.getByRole("header", { name: "Mis viajes" })).toBeTruthy();
  });

  it("la acción es un botón con su etiqueta y llama a onPress", async () => {
    const onPress = jest.fn();
    await render(<LargeTitle title="Mis viajes" action={{ label: "Nuevo viaje", onPress }} />);
    await fireEvent.press(screen.getByRole("button", { name: "Nuevo viaje" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("sin acción no hay botones", async () => {
    await render(<LargeTitle title="Mi perfil" />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
