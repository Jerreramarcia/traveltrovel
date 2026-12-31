// Centinela: el bundle de producción no debe contener la maqueta. Busca en `dist/**` (o en el
// directorio del primer argumento) la cadena centinela y además cada literal de 16 o más
// caracteres de `src/maqueta/**` (cadenas entre comillas y texto JSX, sin los tests): sale con 1 si
// alguno aparece o si no hay directorio. Así una pieza de la maqueta que no importa el centinela
// tampoco puede colarse.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SENTINEL = "MAQUETA_CENTINELA_7f3a";
const MAQUETA_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../src/maqueta");
const MIN_LENGTH = 16;
// Literales de la maqueta que también son legítimos en el código de la app (se comprobó que cada
// uno aparece en código de producción). Añade uno solo si de verdad se comparte, con el motivo.
const SHARED_LITERALS = new Set([
  // Marcador de posición del correo, igual en `locales/es.json` (loginEmail).
  "nombre@correo.com",
  // Motivo de una subida fallida, también en `locales/es.json` (medios.uploads.errors).
  "No se pudo subir",
  // Rutas, cabeceras y códigos del contrato de la API, que usa el cliente real.
  "application/json",
  "TRIP_DAYS_HAVE_STOPS",
  "PLAN_DOES_NOT_FIT",
  "PLAN_ALREADY_EXISTS",
  "/v1/viajes/{tripId}",
  "/v1/viajes/{tripId}/paradas",
  "/v1/viajes/{tripId}/paradas/{stopId}",
  "/v1/identidad/renovar",
  "/v1/notificaciones",
  "/v1/viajes/{tripId}/viajeros",
  "/v1/viajes/{tripId}/invitaciones/enlace",
  "/v1/viajes/{tripId}/gastos",
  "/v1/viajes/{tripId}/saldos",
  // Código de error del contrato que la app traduce a «Ya se lo recordaste hoy».
  "REMINDER_TOO_SOON",
  // Tipos de aviso del contrato: la app pinta su texto e icono por tipo.
  "invitation_declined",
  "organizer_changed",
  "payment_reminder",
  // Código de error del contrato que la app traduce a «Otra persona acaba de ocupar esa ficha».
  "GUEST_ALREADY_CLAIMED",
  // Títulos de los documentos legales: vienen del contrato (`@app/contracts`) y de `es.json`.
  "Política de privacidad",
  "Soy mayor de 18 años",
  // Parte del mensaje de error de `useSystemStatus` («GET /v1/sistema/estado respondió …»).
  "GET /v1/sistema/estado",
  // Nombre de campo de la respuesta de paradas, que lee el código de viajes.
  "travelFromPrevious",
  // Códigos de error del contrato que Valorar traduce a su texto (comunidad/RateScreen).
  "REVIEW_MEDIA_MISSING",
  "REVIEW_NOT_ALLOWED",
  "ALREADY_REVIEWED",
  // Código de error del contrato con el que Nueva lista vuelve a preguntar «Tu perfil pasará a ser
  // público» (guardados/NewListScreen).
  "PROFILE_NOT_PUBLIC",
]);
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

// El archivo más reciente de una carpeta (0 si no hay ninguno o no existe).
function newestMtime(folder) {
  if (!existsSync(folder)) return 0;
  let newest = 0;
  for (const file of files(folder)) newest = Math.max(newest, statSync(file).mtimeMs);
  return newest;
}

// Un dist anterior al código no dice nada de la maqueta actual: falla en vez de dar un falso verde.
const APP_DIR = resolve(MAQUETA_DIR, "../..");
const sourceMtime = Math.max(newestMtime(join(APP_DIR, "src")), newestMtime(join(APP_DIR, "app")));
if (newestMtime(dir) < sourceMtime) {
  console.error("check:maqueta: dist está viejo: ejecuta pnpm build");
  process.exit(1);
}

// Literales entre comillas y texto JSX de la maqueta (sin `*.test.*`).
function maquetaLiterals() {
  const found = new Set();
  const quoted = /"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'|`((?:[^`\\]|\\.)*)`/g;
  const jsxText = />([^<>{}=\n][^<>{}]*)</g;
  for (const file of files(MAQUETA_DIR)) {
    if (!/\.tsx?$/.test(file) || /\.test\.tsx?$/.test(file)) continue;
    const source = readFileSync(file, "utf8");
    for (const match of source.matchAll(quoted)) {
      const text = match[1] ?? match[2] ?? match[3] ?? "";
      if (!text.includes("${") && !text.includes("\\")) found.add(text);
    }
    for (const match of source.matchAll(jsxText)) found.add(match[1].trim());
  }
  return [...found].filter((text) => text.length >= MIN_LENGTH && !SHARED_LITERALS.has(text));
}

// Hermes guarda las cadenas con caracteres no ASCII (acentos, ñ) en UTF-16LE: se busca también así.
const needles = [SENTINEL, ...maquetaLiterals()].map((text) => ({
  text,
  variants: [Buffer.from(text), Buffer.from(text, "utf16le")],
}));
const leaks = [];
let scanned = 0;
for (const file of files(dir)) {
  scanned += 1;
  const content = readFileSync(file);
  for (const needle of needles) {
    if (needle.variants.some((bytes) => content.includes(bytes)))
      leaks.push({ file, text: needle.text });
  }
}

if (scanned === 0) {
  console.error(`check:maqueta: ${dir} está vacío.`);
  process.exit(1);
}
if (leaks.length > 0) {
  console.error(`check:maqueta: la maqueta se ha colado en el bundle en:`);
  for (const { file, text } of leaks) console.error(`  ${file}: "${text}"`);
  process.exit(1);
}
console.log(
  `check:maqueta: bien, ni ${SENTINEL} ni ${needles.length - 1} literales de la maqueta aparecen en ${scanned} archivos de ${dir}.`,
);
