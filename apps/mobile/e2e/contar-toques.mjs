// Cuenta los toques de un flujo de Maestro: las órdenes `tapOn`, `longPressOn` y `doubleTapOn`,
// también las de dentro de `runFlow`, `repeat` y `retry` (spec de la 6c §5.7; escribir no cuenta).
// Los `runFlow` a otro archivo son la preparación (entrar, llegar a la pantalla): no se cuentan,
// pero se nombran en la salida para que no escondan toques.
// Uso: `node e2e/contar-toques.mjs <flujo.yaml> [--max N]`. Sale con 1 si pasa de N y con 2 si no
// puede contar.
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { parseArgs } from "node:util";
import { parseAllDocuments } from "yaml";

const TAPS = new Set(["tapOn", "longPressOn", "doubleTapOn"]);

function fail(message) {
  console.error(`contar-toques: ${message}`);
  process.exit(2);
}

const skipped = [];

function count(commands) {
  let total = 0;
  for (const command of commands ?? []) {
    if (typeof command !== "object" || command === null) continue;
    for (const [name, value] of Object.entries(command)) {
      if (TAPS.has(name)) total += typeof value === "object" ? (value?.repeat ?? 1) : 1;
      else if (name === "runFlow") {
        const file = typeof value === "string" ? value : value?.file;
        if (file !== undefined) skipped.push(file);
        else total += count(value?.commands);
      } else if (name === "retry") total += count(value?.commands);
      else if (name === "repeat") {
        const inside = count(value?.commands);
        const times = Number(value?.times);
        if (inside > 0 && !Number.isInteger(times))
          fail("un `repeat` sin `times` no se puede contar");
        total += inside > 0 ? inside * times : 0;
      }
    }
  }
  return total;
}

let args;
try {
  args = parseArgs({ allowPositionals: true, options: { max: { type: "string" } } });
} catch (error) {
  fail(error.message);
}
const [path] = args.positionals;
if (path === undefined) fail("uso: node e2e/contar-toques.mjs <flujo.yaml> [--max N]");
const max = args.values.max === undefined ? null : Number(args.values.max);
if (max !== null && !Number.isInteger(max)) fail("--max tiene que ser un número entero");

let source;
try {
  source = readFileSync(path, "utf8");
} catch (error) {
  fail(`${path}: ${error.code === "ENOENT" ? "no existe" : error.message}`);
}
const documents = parseAllDocuments(source);
const broken = documents.flatMap((document) => document.errors);
if (broken.length > 0) fail(`${path}: ${broken[0].message}`);

const taps = count(documents.at(-1)?.toJS());
console.log(`${basename(path)}: ${taps} toques`);
if (skipped.length > 0) console.log(`sin contar (otros archivos): ${skipped.join(", ")}`);
if (max !== null && taps > max) {
  console.error(`contar-toques: ${taps} toques, y el máximo es ${max}`);
  process.exit(1);
}
