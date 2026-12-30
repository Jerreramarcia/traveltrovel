// Comparador de capturas: para cada entrada de `comparar.json` captura el boceto y la pantalla de
// la app (maqueta en http://localhost:8081, o el puerto de `MAQUETA_PORT`) con Chrome headless y escribe
// `.comparar/index.html` con cada par lado a lado, el boceto a la izquierda.
// Uso: pnpm --filter @app/mobile comparar [id…]   (sin ids, todas las entradas)
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const MOBILE = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DISENOS = resolve(MOBILE, "../../disenos");
const OUT = join(MOBILE, ".comparar");
const APP = `http://localhost:${process.env.MAQUETA_PORT ?? "8081"}`;
const CHROME = process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";

function fail(message) {
  console.error(`comparar: ${message}`);
  process.exit(1);
}

const entries = JSON.parse(readFileSync(join(MOBILE, "comparar.json"), "utf8"));
const wanted = process.argv.slice(2);
const unknown = wanted.filter((id) => !entries.some((entry) => entry.id === id));
if (unknown.length > 0) {
  fail(
    `ids desconocidos: ${unknown.join(", ")}. Disponibles: ${entries.map((e) => e.id).join(", ")}`,
  );
}
const selected =
  wanted.length === 0 ? entries : entries.filter((entry) => wanted.includes(entry.id));

if (!existsSync(CHROME)) {
  fail(`no encuentro Chrome en ${CHROME}. Define CHROME_PATH con la ruta de chrome.exe.`);
}
if (!existsSync(DISENOS)) fail(`no existe la carpeta de bocetos ${DISENOS}.`);

try {
  await fetch(APP, { signal: AbortSignal.timeout(3000) });
} catch {
  fail(`la maqueta no responde en ${APP}. Arráncala antes con: pnpm --filter @app/mobile maqueta`);
}

mkdirSync(OUT, { recursive: true });
const profile = mkdtempSync(join(tmpdir(), "comparar-chrome-"));

function shoot(url, png) {
  const run = spawnSync(
    CHROME,
    [
      "--headless=new",
      "--disable-gpu",
      "--hide-scrollbars",
      "--no-first-run",
      `--user-data-dir=${profile}`,
      "--window-size=390,844",
      "--virtual-time-budget=8000",
      `--screenshot=${png}`,
      url,
    ],
    { stdio: "ignore", timeout: 60_000 },
  );
  return run.status === 0 && existsSync(png);
}

// `ancho=390`: Chrome headless no baja de ~500 px de ventana; la maqueta limita la app a 390 px.
function appUrl({ ruta, sesion }) {
  const extra = sesion === false ? "sesion=no&ancho=390" : "ancho=390";
  return `${APP}${ruta}${ruta.includes("?") ? "&" : "?"}${extra}`;
}

const pairs = [];
for (const entry of selected) {
  const boceto = join(DISENOS, entry.boceto);
  if (!existsSync(boceto)) fail(`no existe el boceto ${boceto} (entrada ${entry.id}).`);
  const left = `${entry.id}.boceto.png`;
  const right = `${entry.id}.app.png`;
  const okLeft = shoot(pathToFileURL(boceto).href, join(OUT, left));
  const okRight = shoot(appUrl(entry), join(OUT, right));
  console.log(`${entry.id}: boceto ${okLeft ? "ok" : "FALLA"}, app ${okRight ? "ok" : "FALLA"}`);
  pairs.push({ entry, left: okLeft ? left : null, right: okRight ? right : null });
}
rmSync(profile, { recursive: true, force: true });

const escape = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const image = (src, alt) =>
  src === null
    ? `<p class="falta">sin captura</p>`
    : `<img src="${src}" alt="${escape(alt)}" width="390">`;
const html = `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><title>Comparar bocetos y app</title>
<style>
body{font-family:system-ui,sans-serif;margin:24px;background:#eef1f0;color:#10231F}
section{margin-bottom:40px}h2{margin:0 0 4px}p.meta{margin:0 0 12px;font-size:13px;color:#51615d}
.par{display:flex;gap:16px;align-items:flex-start}figure{margin:0}
figcaption{font-size:12px;margin-bottom:4px;font-weight:600}
img{display:block;border:1px solid #c9d1ce;background:#fff}.falta{color:#b00020}
</style></head><body>
<h1>Comparar bocetos y app</h1>
${pairs
  .map(
    ({ entry, left, right }) => `<section id="${escape(entry.id)}">
<h2>${escape(entry.id)}</h2>
<p class="meta">${escape(entry.boceto)} &middot; ${escape(appUrl(entry))}</p>
<div class="par">
<figure><figcaption>Boceto</figcaption>${image(left, `Boceto ${entry.boceto}`)}</figure>
<figure><figcaption>App</figcaption>${image(right, `App ${entry.ruta}`)}</figure>
</div></section>`,
  )
  .join("\n")}
</body></html>
`;
writeFileSync(join(OUT, "index.html"), html);
console.log(`comparar: ${pairs.length} pares en ${join(OUT, "index.html")}`);
if (pairs.some((pair) => pair.left === null || pair.right === null)) process.exit(1);
