import { colors } from "./tokens";

describe("tokens", () => {
  it("exposes the exact brand colors", () => {
    expect(colors).toEqual({
      background: "#F3F5F4",
      text: "#10231F",
      accent: "#0B6E5F",
      accentLight: "#DCEFEA",
      border: "#DDE4E1",
      textSecondary: "#52625E",
    });
  });
});
