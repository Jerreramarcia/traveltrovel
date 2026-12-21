// Centinela: el bundle de producción no debe contener la maqueta. Busca la cadena centinela en
// `dist/**` (o en el directorio del primer argumento): sale con 1 si aparece o si no hay directorio.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

const SENTINEL = "MAQUETA_CENTINELA_7f3a";
const dir = resolve(process.argv[2] ?? "dist");

if (!existsSync(dir) || !statSync(dir).isDirectory()) {
  console.error(`check:maqueta: no existe ${dir}. Ejecuta antes el build (pnpm build).`);
  process.exit(1);
}

function* files(folder) {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) yield* files(path);
    else yield path;
  }
}

const needle = Buffer.from(SENTINEL);
const leaks = [];
let scanned = 0;
for (const file of files(dir)) {
  scanned += 1;
  if (readFileSync(file).includes(needle)) leaks.push(file);
}

if (scanned === 0) {
  console.error(`check:maqueta: ${dir} está vacío.`);
  process.exit(1);
}
if (leaks.length > 0) {
  console.error(`check:maqueta: la maqueta se ha colado en el bundle (${SENTINEL}) en:`);
  for (const file of leaks) console.error(`  ${file}`);
  process.exit(1);
}
console.log(`check:maqueta: bien, ${SENTINEL} no aparece en ${scanned} archivos de ${dir}.`);
