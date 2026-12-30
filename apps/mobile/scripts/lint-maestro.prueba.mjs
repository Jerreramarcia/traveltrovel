// Prueba de lint-maestro.mjs con el ejecutor de Node (`node --test`): corre dentro de `pnpm test`.
// No se llama `.test.` para que Jest no la recoja.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const script = join(dirname(fileURLToPath(import.meta.url)), "lint-maestro.mjs");
const run = (dir) =>
  spawnSync(process.execPath, dir === undefined ? [script] : [script, dir], { encoding: "utf8" });

describe("lint:maestro", () => {
  let dir;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "maestro-"));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("devuelve 0 con los flujos reales de e2e/", () => {
    assert.equal(run().status, 0);
  });

  it("revisa también los flujos de comun/", () => {
    mkdirSync(join(dir, "comun"));
    writeFileSync(join(dir, "ok.yaml"), "appId: com.ejemplo\n---\n- launchApp\n");
    writeFileSync(join(dir, "comun", "roto.yaml"), "appId: x\n---\n- tapOn: [sin cerrar\n");
    const result = run(dir);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /comun\/roto\.yaml/);
  });

  it("devuelve 1 con un YAML roto", () => {
    writeFileSync(join(dir, "roto.yaml"), "appId: x\n---\n- tapOn: [sin cerrar\n");
    const result = run(dir);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /roto\.yaml/);
  });

  it("devuelve 1 si el primer documento no tiene appId", () => {
    writeFileSync(join(dir, "sin-appid.yaml"), "name: x\n---\n- launchApp\n");
    assert.equal(run(dir).status, 1);
  });

  it("devuelve 0 con un flujo válido de varios documentos", () => {
    writeFileSync(join(dir, "ok.yaml"), "# comentario\nappId: com.ejemplo\n---\n- launchApp\n");
    assert.equal(run(dir).status, 0);
  });
});
