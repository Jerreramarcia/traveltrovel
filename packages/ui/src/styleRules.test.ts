import fs from "node:fs";
import path from "node:path";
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
