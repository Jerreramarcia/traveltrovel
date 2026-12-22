import { colors, coverGradientFor, coverGradients } from "./tokens";

describe("tokens", () => {
  it("exposes the exact brand colors", () => {
    expect(colors).toMatchObject({
      background: "#F3F5F4",
      text: "#10231F",
      accent: "#0B6E5F",
      accentLight: "#DCEFEA",
      border: "#DDE4E1",
      textSecondary: "#52625E",
    });
  });

  it("exposes the colors added from the mockups", () => {
    expect(colors).toMatchObject({
      danger: "#D63A1F",
      dangerLight: "#FCE6E1",
      warning: "#8A5A00",
      white: "#FFFFFF",
    });
  });

  it("expone el texto sobre fondo oscuro de «Hoy»", () => {
    expect(colors).toMatchObject({ onDarkAccent: "#9FD6C9", onDarkMuted: "#C9D8D3" });
  });

  it("coverGradientFor es estable y está en la paleta", () => {
    expect(coverGradientFor("abc")).toEqual(coverGradientFor("abc"));
    expect(coverGradients).toContainEqual(coverGradientFor("abc"));
  });

  it("coverGradientFor reparte ids distintos", () => {
    const ids = Array.from({ length: 50 }, (_, i) => `id-${String(i)}`);
    expect(new Set(ids.map((id) => coverGradientFor(id).join())).size).toBeGreaterThan(1);
  });
});
