import { StyleSheet, type ViewStyle } from "react-native";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { TextField } from "./TextField";

describe("TextField", () => {
  it("la etiqueta es visible y es el accessibilityLabel del campo", async () => {
    await render(<TextField label="Correo" value="" onChangeText={() => {}} />);
    expect(screen.getByText("Correo")).toBeTruthy();
    expect(screen.getByLabelText("Correo")).toBeTruthy();
  });

  it("avisa de los cambios", async () => {
    const onChangeText = jest.fn();
    await render(<TextField label="Correo" value="" onChangeText={onChangeText} />);
    await fireEvent.changeText(screen.getByLabelText("Correo"), "a@b.c");
    expect(onChangeText).toHaveBeenCalledWith("a@b.c");
  });

  it("anuncia el error", async () => {
    await render(
      <TextField label="Correo" value="x" onChangeText={() => {}} error="Correo no válido" />,
    );
    expect(screen.getByText("Correo no válido").props.accessibilityLiveRegion).toBe("polite");
  });

  it("el error es una alerta", async () => {
    await render(<TextField label="Correo" value="x" onChangeText={() => {}} error="Mal" />);
    expect(screen.getByRole("alert")).toBeTruthy();
  });

  it("sin error no hay mensaje de error", async () => {
    await render(<TextField label="Correo" value="" onChangeText={() => {}} help="Tu correo" />);
    expect(screen.getByText("Tu correo")).toBeTruthy();
    expect(screen.queryByText("Correo no válido")).toBeNull();
  });

  it("con error y ayuda muestra el error en lugar de la ayuda", async () => {
    await render(
      <TextField label="Correo" value="" onChangeText={() => {}} error="Mal" help="Tu correo" />,
    );
    expect(screen.getByText("Mal")).toBeTruthy();
    expect(screen.queryByText("Tu correo")).toBeNull();
  });

  it("pasa el resto de props al TextInput", async () => {
    await render(
      <TextField label="Clave" value="" onChangeText={() => {}} secureTextEntry maxLength={20} />,
    );
    const input = screen.getByLabelText("Clave");
    expect(input.props.secureTextEntry).toBe(true);
    expect(input.props.maxLength).toBe(20);
  });

  it("flush quita el margen inferior", async () => {
    await render(<TextField label="A" value="" onChangeText={() => {}} flush />);
    const container = screen.getByText("A").parent;
    expect(StyleSheet.flatten(container?.props.style as ViewStyle)).toMatchObject({
      marginBottom: 0,
    });
  });

  it("multiline deja una caja alta que crece con el texto", async () => {
    await render(<TextField label="Notas" value="" onChangeText={() => {}} multiline />);
    const input = screen.getByLabelText("Notas");
    expect(StyleSheet.flatten(input.props.style)).toMatchObject({
      minHeight: 96,
      textAlignVertical: "top",
    });
  });
});
