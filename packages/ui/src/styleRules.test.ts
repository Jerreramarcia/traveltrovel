import fs from "node:fs";
import path from "node:path";
import { StyleSheet } from "react-native";
import { coverGradients, fonts, typography } from "./tokens";

describe("reglas de estilo", () => {
  it("ningún estilo de typography usa fontWeight", () => {
    for (const style of Object.values(typography)) expect(style).not.toHaveProperty("fontWeight");
  });

  it("cada estilo de typography usa una familia de fonts", () => {
    const families: string[] = Object.values(fonts);
    for (const style of Object.values(typography)) expect(families).toContain(style.fontFamily);
  });

  it("los degradados de portada son pares de colores", () => {
    for (const pair of coverGradients) expect(pair).toHaveLength(2);
  });
});

describe("fuentes de las piezas", () => {
  it("ninguna pieza de @app/ui usa fontWeight (en Android se ignora con fuente propia)", () => {
    const dir = __dirname;
    const sources = fs
      .readdirSync(dir)
      .filter((name) => /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name));
    expect(sources.length).toBeGreaterThan(0);
    for (const name of sources) {
      expect({
        name,
        usesFontWeight: fs.readFileSync(path.join(dir, name), "utf8").includes("fontWeight"),
      }).toEqual({ name, usesFontWeight: false });
    }
  });
});

describe("alturas de las piezas", () => {
  // Rayas decorativas sin texto: su altura es el grosor del borde.
  const decorativas = new Set(["divider"]);

  it("ninguna pieza con texto usa height fija (texto grande del sistema): minHeight", () => {
    const dir = __dirname;
    const sources = fs
      .readdirSync(dir)
      .filter((name) => /\.tsx$/.test(name) && !/\.test\.tsx$/.test(name));
    let revisadas = 0;
    for (const name of sources) {
      const mod = jest.requireActual<{ styles?: Record<string, unknown> }>(path.join(dir, name));
      if (!mod.styles) continue;
      revisadas += 1;
      for (const [key, style] of Object.entries(mod.styles)) {
        if (decorativas.has(key)) continue;
        const flat = StyleSheet.flatten(style as object) as Record<string, unknown>;
        expect({ name, key, height: flat.height }).toEqual({ name, key, height: undefined });
      }
    }
    // Todas las piezas con estilos exportados: Button, Card, ListRow, ScreenHeader…
    expect(revisadas).toBeGreaterThanOrEqual(10);
  });
});
