// Carga los planes de partida (`contenido/planes/*.json`) en la base de `DATABASE_URL`.
// Idempotente: se ejecuta en cada despliegue, justo después de `db:migrate`.
// Uso: pnpm --filter @app/api seed:planes
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createDb } from "../platform/db.js";
import { uuidv7 } from "../platform/uuid.js";
import {
  DrizzlePlanRepository,
  PostgresSearchIndex,
  seedPlans,
  type PlanFile,
} from "../modules/planes/index.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("Falta DATABASE_URL");
  process.exit(1);
}

const DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../../../../contenido/planes");

function readFiles(): PlanFile[] {
  return readdirSync(DIR)
    .filter((name) => name.endsWith(".json") && name !== "plan.schema.json")
    .sort()
    .map((name) => {
      const text = readFileSync(join(DIR, name), "utf8");
      try {
        return { name, content: JSON.parse(text) as unknown };
      } catch (error) {
        throw new Error(
          `${name}: JSON no válido (${error instanceof Error ? error.message : String(error)})`,
          { cause: error },
        );
      }
    });
}

const conn = createDb(databaseUrl);
let code = 0;
try {
  const files = readFiles();
  if (files.length === 0) throw new Error(`No hay planes en ${DIR}`);
  const result = await seedPlans(
    {
      plans: new DrizzlePlanRepository(conn.db),
      search: new PostgresSearchIndex(conn.db),
      newId: () => uuidv7(),
      now: () => new Date(),
    },
    files,
  );
  console.log(
    `Planes de partida: ${String(result.created)} creados, ${String(result.updated)} con versión nueva, ${String(result.unchanged)} sin cambios`,
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  code = 1;
} finally {
  await conn.close();
}
process.exit(code);
