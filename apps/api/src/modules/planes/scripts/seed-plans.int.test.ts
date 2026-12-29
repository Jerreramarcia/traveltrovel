import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { createDb } from "../../../platform/db.js";
import { DrizzlePlanRepository } from "../infrastructure/drizzle-plan-repository.js";
import { PostgresSearchIndex } from "../infrastructure/postgres-search-index.js";
import { nextTestId } from "../testing/fixtures.js";
import { seedPlans, type PlanFile } from "./seed-plans.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL es obligatoria para test:int");

const DIR = join(dirname(fileURLToPath(import.meta.url)), "../../../../../../contenido/planes");
const files = (): PlanFile[] =>
  readdirSync(DIR)
    .filter((name) => name.endsWith(".json") && name !== "plan.schema.json")
    .map((name) => ({
      name,
      content: JSON.parse(readFileSync(join(DIR, name), "utf8")) as unknown,
    }));
const slugs = (list: PlanFile[]) => list.map((f) => (f.content as { id: string }).id);

describe("seedPlans (postgres)", () => {
  const conn = createDb(databaseUrl);
  const plans = new DrizzlePlanRepository(conn.db);
  const search = new PostgresSearchIndex(conn.db);
  const deps = { plans, search, newId: nextTestId, now: () => new Date() };

  afterEach(async () => {
    for (const slug of slugs(files())) {
      const plan = await plans.findBySlug(slug);
      if (!plan) continue;
      await search.remove(plan.id);
      await plans.deletePlan(plan.id);
    }
  });

  it("cargar los seis dos veces deja seis planes con una versión y los encuentra la búsqueda", async () => {
    const list = files();
    expect(await seedPlans(deps, list)).toEqual({ created: 6, updated: 0, unchanged: 0 });
    expect(await seedPlans(deps, list)).toEqual({ created: 0, updated: 0, unchanged: 6 });
    for (const slug of slugs(list)) {
      const plan = await plans.findBySlug(slug);
      expect(plan).toMatchObject({ authorKind: "app", status: "published", featured: true });
      expect(await plans.getVersion(plan?.id ?? "", 1)).not.toBeNull();
      expect(await plans.getVersion(plan?.id ?? "", 2)).toBeNull();
    }
    expect((await search.search({ q: "Lisboa", limit: 10 })).ids.length).toBeGreaterThan(0);
    expect((await search.search({ featured: true, limit: 50 })).ids.length).toBeGreaterThanOrEqual(
      6,
    );
  });

  it("un texto cambiado crea la versión 2 publicada", async () => {
    const list = files();
    await seedPlans(deps, list);
    const changed = structuredClone(list);
    const json = changed.find((f) => (f.content as { id: string }).id === "roma-4-dias")
      ?.content as { resumen: string };
    json.resumen = `${json.resumen} Cambiado.`;
    expect(await seedPlans(deps, changed)).toEqual({ created: 0, updated: 1, unchanged: 5 });
    const plan = await plans.findBySlug("roma-4-dias");
    expect(plan).toMatchObject({ publishedVersion: 2, currentVersion: 2 });
    expect((await plans.getVersion(plan?.id ?? "", 1))?.summary).not.toContain("Cambiado.");
    expect((await plans.getVersion(plan?.id ?? "", 2))?.summary).toContain("Cambiado.");
    // Paradas nuevas con el linaje de las de la 1, guardado en Postgres (origin_stop_id).
    const stops = async (version: number) =>
      (await plans.getVersion(plan?.id ?? "", version))?.itinerary.flatMap((d) => d.stops) ?? [];
    const [v1, v2] = [await stops(1), await stops(2)];
    expect(v1.map((st) => st.originStopId)).toEqual(v1.map((st) => st.id));
    expect(v2.map((st) => st.originStopId)).toEqual(v1.map((st) => st.id));
    expect(v2.map((st) => st.id)).not.toEqual(v1.map((st) => st.id));
  });
});
