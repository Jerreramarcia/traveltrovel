import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { APP_AUTHOR_NAME } from "../application/ports.js";
import { InMemoryPlanRepository } from "../infrastructure/in-memory-plan-repository.js";
import { InMemorySearchIndex } from "../infrastructure/in-memory-search-index.js";
import { nextTestId } from "../testing/fixtures.js";
import { seedPlans, type PlanFile } from "./seed-plans.js";

const DIR = join(dirname(fileURLToPath(import.meta.url)), "../../../../../../contenido/planes");

const realFiles = (): PlanFile[] =>
  readdirSync(DIR)
    .filter((name) => name.endsWith(".json") && name !== "plan.schema.json")
    .map((name) => ({
      name,
      content: JSON.parse(readFileSync(join(DIR, name), "utf8")) as unknown,
    }));

function setup() {
  const plans = new InMemoryPlanRepository();
  const search = new InMemorySearchIndex();
  const deps = { plans, search, newId: nextTestId, now: () => new Date("2026-12-24T10:00:00Z") };
  return { plans, search, deps };
}

describe("seedPlans", () => {
  it("hay seis planes de partida y todos pasan el esquema", async () => {
    const files = realFiles();
    expect(files).toHaveLength(6);
    const { deps } = setup();
    await expect(seedPlans(deps, files)).resolves.toBeDefined();
  });

  it("cargarlos dos veces deja seis planes y una sola versión cada uno", async () => {
    const { plans, search, deps } = setup();
    const files = realFiles();
    const first = await seedPlans(deps, files);
    const second = await seedPlans(deps, files);

    expect(first).toEqual({ created: 6, updated: 0, unchanged: 0 });
    expect(second).toEqual({ created: 0, updated: 0, unchanged: 6 });
    for (const file of files) {
      const slug = (file.content as { id: string }).id;
      const plan = await plans.findBySlug(slug);
      expect(plan).toMatchObject({
        authorKind: "app",
        authorProfileId: null,
        slug,
        status: "published",
        publishedVersion: 1,
        currentVersion: 1,
        featured: true,
        uses: 0,
        sourceTripId: null,
      });
      expect(await plans.getVersion(plan?.id ?? "", 1)).toMatchObject({ state: "published" });
      expect(await plans.getVersion(plan?.id ?? "", 2)).toBeNull();
    }
    const found = await search.search({ featured: true, limit: 20 });
    expect(found.ids).toHaveLength(6);
    expect(APP_AUTHOR_NAME).toBeTruthy();
  });

  it("copia el contenido del JSON a la versión, con las fuentes de cada parada", async () => {
    const { plans, deps } = setup();
    const lisboa = realFiles().find((f) => (f.content as { id: string }).id === "lisboa-3-dias");
    if (!lisboa) throw new Error("falta lisboa-3-dias");
    await seedPlans(deps, [lisboa]);
    const json = lisboa.content as {
      titulo: string;
      consejos: string[];
      itinerario: { paradas: { nombre: string; rincon: boolean; fuentes: string[] }[] }[];
    };
    const plan = await plans.findBySlug("lisboa-3-dias");
    const version = await plans.getVersion(plan?.id ?? "", 1);
    expect(version?.title).toBe(json.titulo);
    expect(version?.tips).toEqual(json.consejos);
    const first = json.itinerario[0]?.paradas[0];
    expect(version?.itinerary[0]?.stops[0]).toMatchObject({
      name: first?.nombre,
      isHiddenGem: first?.rincon,
      sources: first?.fuentes,
    });
  });

  it("cambiar un texto y volver a cargar crea la versión 2 y deja la 1 como estaba", async () => {
    const { plans, search, deps } = setup();
    const files = realFiles();
    await seedPlans(deps, files);
    const changed = structuredClone(files);
    const target = changed.find((f) => (f.content as { id: string }).id === "roma-4-dias");
    const json = target?.content as { resumen: string };
    json.resumen = `${json.resumen} Texto nuevo.`;

    const result = await seedPlans(deps, changed);
    expect(result).toEqual({ created: 0, updated: 1, unchanged: 5 });
    const plan = await plans.findBySlug("roma-4-dias");
    expect(plan).toMatchObject({ publishedVersion: 2, currentVersion: 2, status: "published" });
    expect((await plans.getVersion(plan?.id ?? "", 1))?.summary).not.toContain("Texto nuevo.");
    expect((await plans.getVersion(plan?.id ?? "", 2))?.summary).toContain("Texto nuevo.");
    expect((await plans.getVersion(plan?.id ?? "", 2))?.state).toBe("published");
    const hits = await search.search({ q: "Texto nuevo", limit: 5 });
    expect(hits.ids).toContain(plan?.id);
  });

  it("una versión nueva del contenido conserva el linaje de las paradas: por nombre y, si cambia, por día y orden", async () => {
    const { plans, deps } = setup();
    const files = realFiles();
    await seedPlans(deps, files);
    const changed = structuredClone(files);
    const target = changed.find((f) => (f.content as { id: string }).id === "roma-4-dias");
    type Stop = { nombre: string; queHacer: string };
    const json = target?.content as { itinerario: { paradas: Stop[] }[] };
    const [first, second] = json.itinerario[0]?.paradas ?? [];
    if (!first || !second) throw new Error("roma-4-dias sin paradas");
    // Dos paradas cambian de orden, una cambia de nombre (mismo día y sitio en el día) y otro texto cambia.
    const day = json.itinerario[0] as { paradas: Stop[] };
    day.paradas = [second, first, ...day.paradas.slice(2)];
    const renamed = day.paradas[2] as Stop;
    renamed.nombre = `${renamed.nombre} (renombrada)`.slice(0, 80);
    first.queHacer = `${first.queHacer} Texto nuevo.`;

    await seedPlans(deps, changed);
    const plan = await plans.findBySlug("roma-4-dias");
    const v1 = await plans.getVersion(plan?.id ?? "", 1);
    const v2 = await plans.getVersion(plan?.id ?? "", 2);
    const stops = (v: typeof v1) => v?.itinerary.flatMap((d) => d.stops) ?? [];
    const originOf = (v: typeof v1, at: number) => {
      const stop = stops(v)[at];
      return stop?.originStopId ?? stop?.id;
    };
    // En la 1 cada parada es su propio linaje.
    expect(stops(v1).map((s) => s.originStopId ?? s.id)).toEqual(stops(v1).map((s) => s.id));
    // En la 2: ids nuevos, el linaje de la parada de la que sale.
    expect(stops(v2).map((s) => s.id)).not.toContain(stops(v1)[0]?.id);
    expect(originOf(v2, 0)).toBe(stops(v1)[1]?.id);
    expect(originOf(v2, 1)).toBe(stops(v1)[0]?.id);
    expect(originOf(v2, 2)).toBe(stops(v1)[2]?.id);
    expect(
      stops(v2)
        .slice(3)
        .map((s) => s.originStopId),
    ).toEqual(
      stops(v1)
        .slice(3)
        .map((s) => s.id),
    );
    // Una tercera carga con más cambios sigue el linaje desde la 1.
    first.queHacer = `${first.queHacer} Más.`;
    await seedPlans(deps, changed);
    const v3 = await plans.getVersion(plan?.id ?? "", 3);
    expect(stops(v3).map((s) => s.originStopId)).toEqual(stops(v2).map((s) => s.originStopId));
  });

  it("un JSON que no pasa el esquema falla sin escribir nada, ni siquiera los válidos", async () => {
    const { plans, deps } = setup();
    const files = realFiles();
    const broken = structuredClone(files);
    const json = broken[3]?.content as { ritmo: string };
    json.ritmo = "frenético";

    await expect(seedPlans(deps, broken)).rejects.toThrow(/ritmo/);
    for (const file of files) {
      expect(await plans.findBySlug((file.content as { id: string }).id)).toBeNull();
    }
  });

  it("falla con el nombre del fichero y no escribe nada si falta un campo o el id no casa", async () => {
    const { plans, deps } = setup();
    const files = realFiles();
    const noTitle = structuredClone(files);
    delete (noTitle[0]?.content as { titulo?: string }).titulo;
    await expect(seedPlans(deps, noTitle)).rejects.toThrow(new RegExp(files[0]?.name ?? ""));

    const wrongId = structuredClone(files);
    if (wrongId[1]) wrongId[1].name = "otro-nombre.json";
    await expect(seedPlans(deps, wrongId)).rejects.toThrow(/id/);
    expect(await plans.findBySlug((files[0]?.content as { id: string }).id)).toBeNull();
  });

  it("respeta lo que han hecho los revisores con un plan ya cargado (oculto, sin destacar)", async () => {
    const { plans, deps } = setup();
    const files = realFiles();
    await seedPlans(deps, files);
    const plan = await plans.findBySlug("kioto-4-dias");
    if (!plan) throw new Error("falta kioto");
    await plans.update({ ...plan, status: "hidden", featured: false, uses: 9 });

    const result = await seedPlans(deps, files);
    expect(result.unchanged).toBe(6);
    expect(await plans.findBySlug("kioto-4-dias")).toMatchObject({
      status: "hidden",
      featured: false,
      uses: 9,
    });
  });

  it("un plan existente sin versión publicada no se toca ni se vuelve a publicar", async () => {
    const { plans, deps } = setup();
    const files = realFiles();
    await seedPlans(deps, files);
    const plan = await plans.findBySlug("lisboa-3-dias");
    if (!plan) throw new Error("falta lisboa");
    const withdrawn = { ...plan, status: "rejected" as const, publishedVersion: null };
    await plans.update(withdrawn);
    const changed = structuredClone(files);
    const json = changed.find((f) => (f.content as { id: string }).id === "lisboa-3-dias")
      ?.content as { resumen: string };
    json.resumen = `${json.resumen} Cambiado.`;

    const result = await seedPlans(deps, changed);
    expect(result).toEqual({ created: 0, updated: 0, unchanged: 6 });
    expect(await plans.findBySlug("lisboa-3-dias")).toEqual(withdrawn);
    expect(await plans.getVersion(plan.id, 2)).toBeNull();
  });
});
