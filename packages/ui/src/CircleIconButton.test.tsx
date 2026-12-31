import { fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import { CircleIconButton } from "./CircleIconButton";
import { colors } from "./tokens";

const button = () => screen.getByRole("button", { name: "Volver" });

describe("CircleIconButton", () => {
  it("es un botón con su etiqueta y llama a onPress", async () => {
    const onPress = jest.fn();
    await render(
      <CircleIconButton icon="chevron-left" accessibilityLabel="Volver" onPress={onPress} />,
    );
    await fireEvent.press(button());
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("por debajo de 44 amplía la zona táctil con hitSlopTo44", async () => {
    await render(
      <CircleIconButton
        icon="chevron-left"
        accessibilityLabel="Volver"
        onPress={() => {}}
        size={32}
      />,
    );
    expect(button().props.hitSlop).toEqual({ top: 6, bottom: 6, left: 6, right: 6 });
  });

  it("con expanded dice si abre algo desplegado (un menú)", async () => {
    await render(
      <CircleIconButton
        icon="chevron-left"
        accessibilityLabel="Volver"
        onPress={() => {}}
        expanded={false}
      />,
    );
    expect(button().props.accessibilityState).toEqual({ disabled: false, expanded: false });
  });

  it("con 44 no lleva hitSlop", async () => {
    await render(
      <CircleIconButton icon="chevron-left" accessibilityLabel="Volver" onPress={() => {}} />,
    );
    expect(button().props.hitSlop).toBeUndefined();
  });

  it("con noHitSlop no lleva hitSlop aunque sea pequeño", async () => {
    await render(
      <CircleIconButton
        icon="chevron-left"
        accessibilityLabel="Volver"
        onPress={() => {}}
        size={32}
        noHitSlop
      />,
    );
    expect(button().props.hitSlop).toBeUndefined();
  });

  it("disabled no llama a onPress", async () => {
    const onPress = jest.fn();
    await render(
      <CircleIconButton
        icon="chevron-left"
        accessibilityLabel="Volver"
        onPress={onPress}
        disabled
      />,
    );
    await fireEvent.press(button());
    expect(onPress).not.toHaveBeenCalled();
  });

  it("surface lleva borde y onDark no", async () => {
    const style = () => StyleSheet.flatten(button().props.style as StyleProp<ViewStyle>);
    await render(
      <CircleIconButton icon="chevron-left" accessibilityLabel="Volver" onPress={() => {}} />,
    );
    expect(style()).toMatchObject({ backgroundColor: colors.white, borderColor: colors.border });
    await render(
      <CircleIconButton
        icon="chevron-left"
        accessibilityLabel="Volver"
        onPress={() => {}}
        variant="onDark"
      />,
    );
    expect(style()?.borderWidth).toBeUndefined();
  });
});
