// Ejecuta depcruise sobre el repo real (apps y packages, los que existan).
// Sale con código distinto de 0 si hay alguna violación de severidad error.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const bin = resolve(here, "node_modules/dependency-cruiser/bin/dependency-cruiser.mjs");

const targets = ["apps", "packages"].filter((dir) => existsSync(resolve(root, dir)));
const result = spawnSync(
  process.execPath,
  [
    bin,
    "--config",
    "tooling/boundaries/.dependency-cruiser.cjs",
    "--exclude",
    "(^|/)tooling/boundaries/fixtures/",
    "--output-type",
    "err-long",
    ...targets,
  ],
  { cwd: root, stdio: "inherit" },
);
process.exit(result.status ?? 1);
