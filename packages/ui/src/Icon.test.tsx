import { render, screen } from "@testing-library/react-native";
import { Icon } from "./Icon";
import { icons } from "./icons";

type Json = { props: Record<string, unknown>; children?: Json[] };

function rootJson(): Json {
  return screen.toJSON() as unknown as Json;
}

function svgJson(): Json {
  return rootJson().children?.[0] as Json;
}

describe("Icon", () => {
  it("pinta un Svg sin accesibilidad propia (decorativo)", async () => {
    await render(<Icon name="plus" />);
    const root = rootJson();
    expect(root.props.accessibilityElementsHidden).toBe(true);
    expect(root.props.importantForAccessibility).toBe("no-hide-descendants");
    // En web el Svg reenvía sus props al DOM: no debe recibir las de accesibilidad de RN.
    const svg = svgJson();
    expect(svg.props).not.toHaveProperty("importantForAccessibility");
    expect(svg.props).not.toHaveProperty("accessibilityElementsHidden");
  });

  it("aplica tamaño, color y grosor", async () => {
    await render(<Icon name="search" size={20} color="#0B6E5F" strokeWidth={2.2} />);
    const svg = svgJson();
    expect(svg.props).toMatchObject({ width: 20, height: 20, stroke: "#0B6E5F", strokeWidth: 2.2 });
  });

  it("todo IconName tiene al menos una forma", () => {
    for (const shapes of Object.values(icons)) expect(shapes.length).toBeGreaterThan(0);
  });
});
