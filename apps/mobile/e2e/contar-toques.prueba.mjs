// Prueba de contar-toques.mjs con el ejecutor de Node (`node --test`): corre dentro de `pnpm test`.
// No se llama `.test.` para que Jest no la recoja.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const script = join(here, "contar-toques.mjs");
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });

describe("contar-toques", () => {
  let dir;
  const flow = (body) => {
    const path = join(dir, "flujo.yaml");
    writeFileSync(path, `appId: x\n---\n${body}`);
    return path;
  };
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "toques-"));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("cuenta tapOn, longPressOn y doubleTapOn, y nada más", () => {
    const result = run(
      flow(`- launchApp
- tapOn: "A"
- longPressOn: "B"
- doubleTapOn:
    id: "c"
- inputText: "hola"
- assertVisible: "A"
- swipe:
    direction: UP
`),
    );
    assert.equal(result.status, 0);
    assert.match(result.stdout, /: 3 toques/);
  });

  it("cuenta lo de dentro de runFlow, repeat y retry, y el repeat de tapOn", () => {
    const result = run(
      flow(`- runFlow:
    when:
      visible: "A"
    commands:
      - tapOn: "A"
- repeat:
    times: 3
    commands:
      - tapOn: "B"
- retry:
    commands:
      - tapOn: "C"
- tapOn:
    id: "d"
    repeat: 2
`),
    );
    assert.match(result.stdout, /: 7 toques/);
  });

  it("no sigue los runFlow a otro archivo, pero los nombra", () => {
    const result = run(flow(`- runFlow: comun/entrar.yaml\n- runFlow:\n    file: otro.yaml\n`));
    assert.match(result.stdout, /: 0 toques/);
    assert.match(result.stdout, /sin contar.*comun\/entrar\.yaml, otro\.yaml/);
  });

  it("devuelve 1 si pasan de --max y 0 si no", () => {
    const path = flow(`- tapOn: "A"\n- tapOn: "B"\n`);
    assert.equal(run(path, "--max", "2").status, 0);
    const over = run(path, "--max", "1");
    assert.equal(over.status, 1);
    assert.match(over.stderr, /2 toques.*máximo.*1/);
  });

  it("devuelve 2 si no se puede contar", () => {
    assert.equal(run().status, 2);
    assert.equal(run(flow(`- tapOn: "A"\n`), "--max", "muchos").status, 2);
    assert.equal(run(flow(`- tapOn: [sin cerrar\n`)).status, 2);
    const loop = flow(`- repeat:
    while:
      visible: "A"
    commands:
      - tapOn: "A"
`);
    assert.equal(run(loop).status, 2);
  });

  it("devuelve 2 y lo dice si falta el archivo", () => {
    const result = run(join(dir, "no-existe.yaml"));
    assert.equal(result.status, 2);
    assert.match(result.stderr, /contar-toques: .*no-existe\.yaml/);
  });

  it("el alta desde la parada cuesta 3 toques", () => {
    assert.equal(run(join(here, "anadir-desde-parada.yaml"), "--max", "3").status, 0);
  });
});
