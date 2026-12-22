import { processColor } from "react-native";
import { fireEvent, render, screen, within } from "@testing-library/react-native";
import { TripCard } from "./TripCard";
import { coverGradientFor, layout } from "./tokens";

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

  it("lleva el testID y el texto va antes que la etiqueta de estado", async () => {
    await render(
      <TripCard
        id="a"
        testID="trip-card"
        title="Kioto"
        dates="14–17 oct"
        badge={{ label: "En curso", tone: "accent" }}
        onPress={() => {}}
      />,
    );
    const texts = within(screen.getByTestId("trip-card")).getAllByText(/\S/);
    expect(texts.map((node) => node.props.children as string)).toEqual([
      "Kioto",
      "14–17 oct",
      "En curso",
    ]);
  });

  it("sin onPress no es un botón (portada de la ficha) y es más baja", async () => {
    await render(<TripCard id="a" compact testID="hero" title="Kioto" dates="14–17 oct" />);
    expect(screen.queryByRole("button")).toBeNull();
    const style = Object.assign(
      {},
      ...(screen.getByTestId("hero").props.style as object[]).filter(Boolean),
    ) as object;
    expect(style).toMatchObject({ minHeight: layout.tripHero });
  });
});
