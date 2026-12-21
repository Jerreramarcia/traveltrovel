import { processColor } from "react-native";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { TripCard } from "./TripCard";
import { coverGradientFor } from "./tokens";

type Node = { props?: { colors?: unknown }; children?: unknown };

// Recorre el árbol renderizado y devuelve los `colors` de cada degradado, en orden.
function gradientColors(node: unknown): unknown[] {
  if (Array.isArray(node)) return node.flatMap(gradientColors);
  if (typeof node !== "object" || node === null) return [];
  const { props, children } = node as Node;
  return [...(props?.colors ? [props.colors] : []), ...gradientColors(children)];
}

describe("TripCard", () => {
  it("recorta un título de 60 caracteres a dos líneas y usa el degradado del id", async () => {
    const title = "T".repeat(60);
    await render(
      <TripCard id="trip-1" title={title} dates="14–17 oct" subtitle="S" onPress={() => {}} />,
    );
    expect(screen.getByText(title).props.numberOfLines).toBe(2);
    expect(screen.getByText("S").props.numberOfLines).toBe(1);
    expect(gradientColors(screen.toJSON())[0]).toEqual(
      coverGradientFor("trip-1").map((hex) => processColor(hex)),
    );
  });

  it("es un botón con su etiqueta, llama a onPress y muestra la etiqueta de estado", async () => {
    const onPress = jest.fn();
    await render(
      <TripCard
        id="a"
        title="Kioto"
        dates="14–17 oct"
        badge={{ label: "En curso", tone: "accent" }}
        accessibilityLabel="Kioto, en curso"
        onPress={onPress}
      />,
    );
    await fireEvent.press(screen.getByRole("button", { name: "Kioto, en curso" }));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(screen.getByText("En curso")).toBeTruthy();
  });
});
