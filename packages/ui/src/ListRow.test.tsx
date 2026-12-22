import { Text } from "react-native";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { ListRow, ListSection } from "./ListRow";

describe("ListRow", () => {
  it("con onPress es un botón con su etiqueta y llama a onPress", async () => {
    const onPress = jest.fn();
    await render(<ListRow label="Idioma" value="Español" onPress={onPress} />);
    await fireEvent.press(screen.getByRole("button", { name: /Idioma/ }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("sin onPress no es un botón", async () => {
    await render(<ListRow label="Idioma" value="Español" />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("Idioma")).toBeTruthy();
  });

  it("recorta un valor largo a una línea", async () => {
    await render(<ListRow label="Correo" value={"x".repeat(120)} />);
    expect(screen.getByText("x".repeat(120)).props.numberOfLines).toBe(1);
  });

  it("la etiqueta ocupa como mucho dos líneas", async () => {
    await render(<ListRow label={"y".repeat(120)} />);
    expect(screen.getByText("y".repeat(120)).props.numberOfLines).toBe(2);
  });

  it("con trailing check la fila está seleccionada", async () => {
    await render(<ListRow label="Español" trailing="check" onPress={() => {}} />);
    expect(screen.getByRole("button", { name: /Español/, selected: true })).toBeTruthy();
  });

  it("sin trailing check la fila no está seleccionada", async () => {
    await render(<ListRow label="English" onPress={() => {}} />);
    expect(screen.queryByRole("button", { name: /English/, selected: true })).toBeNull();
  });

  it("traspasa la pista de accesibilidad", async () => {
    await render(
      <ListRow label="Idioma" onPress={() => {}} accessibilityHint="Cambia el idioma" />,
    );
    expect(screen.getByRole("button", { name: /Idioma/ }).props.accessibilityHint).toBe(
      "Cambia el idioma",
    );
  });

  it("acepta un nodo como trailing", async () => {
    await render(<ListRow label="Avisos" trailing={<Text>Extra</Text>} />);
    expect(screen.getByText("Extra")).toBeTruthy();
  });
});

describe("ListSection", () => {
  it("pinta el título y sus filas", async () => {
    await render(
      <ListSection title="Cuenta">
        <ListRow label="Idioma" />
      </ListSection>,
    );
    expect(screen.getByText("Cuenta")).toBeTruthy();
    expect(screen.getByText("Idioma")).toBeTruthy();
  });

  it("sin título solo pinta las filas", async () => {
    await render(
      <ListSection>
        <ListRow label="Idioma" />
      </ListSection>,
    );
    expect(screen.getByText("Idioma")).toBeTruthy();
  });
});
