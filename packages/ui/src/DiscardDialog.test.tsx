import { fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import { DiscardDialog } from "./DiscardDialog";
import { colors } from "./tokens";

describe("DiscardDialog", () => {
  it("pinta el título y los dos botones, cada uno con su acción", async () => {
    const onKeep = jest.fn();
    const onDiscard = jest.fn();
    await render(
      <DiscardDialog
        visible
        title="¿Descartar el recuerdo?"
        message="Perderás la nota y las fotos elegidas."
        onKeep={onKeep}
        onDiscard={onDiscard}
      />,
    );
    expect(screen.getByText("¿Descartar el recuerdo?")).toBeTruthy();
    expect(screen.getByText("Perderás la nota y las fotos elegidas.")).toBeTruthy();
    // Boceto Descartar: primero «Seguir editando» relleno y debajo «Descartar» solo texto en rojo.
    const buttons = screen.getAllByRole("button");
    expect(buttons.map((b) => b.props.accessibilityLabel as string)).toEqual([
      "Seguir editando",
      "Descartar",
    ]);
    const background = (i: number) =>
      StyleSheet.flatten(buttons[i]?.props.style as StyleProp<ViewStyle>)?.backgroundColor;
    expect(background(0)).toBe(colors.cta);
    expect(background(1)).toBeUndefined();
    expect(
      StyleSheet.flatten(screen.getByText("Descartar").props.style as StyleProp<TextStyle>),
    ).toMatchObject({ color: colors.danger });
    await fireEvent.press(screen.getByRole("button", { name: "Seguir editando" }));
    expect(onKeep).toHaveBeenCalledTimes(1);
    expect(onDiscard).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "Descartar" }));
    expect(onDiscard).toHaveBeenCalledTimes(1);
  });

  it("no pinta nada cuando no está visible", async () => {
    await render(
      <DiscardDialog
        visible={false}
        title="t"
        message="m"
        onKeep={() => {}}
        onDiscard={() => {}}
      />,
    );
    expect(screen.queryByText("t")).toBeNull();
  });
});
