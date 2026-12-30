// Comprueba que los flujos de Maestro (`e2e/*.yaml` y los de sus subcarpetas, como `e2e/comun/`)
// se leen y que cada uno declara `appId` en su primer documento. Maestro no corre en el CI (no
// hay dispositivo), así que un YAML roto solo se descubriría a mano.
// Uso: `node scripts/lint-maestro.mjs [carpeta]` (por defecto `e2e/`).
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseAllDocuments } from "yaml";

const dir = process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), "..", "e2e");
const files = readdirSync(dir, { recursive: true })
  .map((name) => name.split(sep).join("/"))
  .filter((name) => name.endsWith(".yaml"))
  .sort();
const errors = [];

if (files.length === 0) errors.push(`${dir}: no hay ningún flujo .yaml`);

for (const name of files) {
  const documents = parseAllDocuments(readFileSync(join(dir, name), "utf8"));
  const broken = documents.flatMap((doc) => doc.errors);
  if (broken.length > 0) {
    for (const error of broken) errors.push(`${name}: ${error.message}`);
    continue;
  }
  const appId = documents[0]?.toJS()?.appId;
  if (typeof appId !== "string" || appId === "") {
    errors.push(`${name}: el primer documento no tiene appId`);
  }
}

if (errors.length > 0) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log(`lint:maestro: ${files.length} flujo(s) correctos`);
