// Jest corre en Node, pero la app no trae sus tipos: se declara lo que se usa.
declare const __dirname: string;
const { readdirSync, readFileSync } = jest.requireActual<{
  readdirSync: (path: string, options: { recursive: true; encoding: "utf8" }) => string[];
  readFileSync: (path: string, encoding: "utf8") => string;
}>("node:fs");

it("un solo icono para guardar: en planes no queda ningún corazón", () => {
  const withHeart = readdirSync(__dirname, { recursive: true, encoding: "utf8" })
    .filter((file) => /\.tsx?$/.test(file) && !file.includes(".test."))
    .filter((file) => /["']heart["']/.test(readFileSync(`${__dirname}/${file}`, "utf8")));
  expect(withHeart).toEqual([]);
});
