import { render, screen } from "@testing-library/react-native";
import { Icon } from "./Icon";
import { icons } from "./icons";

type SvgJson = { props: Record<string, unknown> };

function svgJson(): SvgJson {
  return screen.toJSON() as unknown as SvgJson;
}

describe("Icon", () => {
  it("pinta un Svg sin accesibilidad propia (decorativo)", async () => {
    await render(<Icon name="plus" />);
    const svg = svgJson();
    expect(svg.props.accessibilityElementsHidden).toBe(true);
    expect(svg.props.importantForAccessibility).toBe("no-hide-descendants");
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
