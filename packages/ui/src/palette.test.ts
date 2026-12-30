import { colors } from "./palette";

// Contraste WCAG 2.1: luminancia relativa de cada color `#RRGGBB`.
function luminance(hex: string): number {
  const channel = (start: number) => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

describe("contraste de la paleta", () => {
  it("la fórmula da 21 entre blanco y negro", () => {
    expect(contrast(colors.white, colors.black)).toBeCloseTo(21);
  });

  it.each([
    ["background", colors.background],
    ["warningLight", colors.warningLight],
  ])("warning sobre %s llega a 4,5:1", (_, background) => {
    expect(contrast(colors.warning, background)).toBeGreaterThanOrEqual(4.5);
  });
});
