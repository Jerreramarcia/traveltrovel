import { z } from "zod";
import type { PlanRepository } from "../application/plan-repository.js";
import { reindexPlan } from "../application/reindex.js";
import type { SearchIndex } from "../application/search-index.js";
import { lineageOf, type Plan, type PlanDay, type PlanVersion } from "../domain/plan.js";

/** Un fichero de `contenido/planes`: su nombre y su JSON ya leído. */
export type PlanFile = { name: string; content: unknown };

export type SeedDeps = {
  plans: PlanRepository;
  search: SearchIndex;
  newId: () => string;
  now: () => Date;
};

export type SeedResult = { created: number; updated: number; unchanged: number };

const url = z.string().regex(/^https:\/\//, "debe empezar por https://");

// Los mismos valores y límites que `contenido/planes/plan.schema.json` (lo comprueba `validar.mjs`
// en el CI; aquí se repite porque el script no puede escribir nada de un plan que no cumpla).
const stopSchema = z.strictObject({
  hora: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  duracionMin: z.number().int().min(10).max(300),
  nombre: z.string().min(1).max(80),
  tipo: z.enum([
    "monumento",
    "museo",
    "barrio",
    "paseo",
    "mirador",
    "mercado",
    "comida",
    "cafe",
    "bar",
    "parque",
    "tienda",
    "templo",
    "experiencia",
  ]),
  barrio: z.string().max(60),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  precio: z.enum(["gratis", "€", "€€", "€€€"]),
  rincon: z.boolean(),
  queHacer: z.string().min(60).max(420),
  consejo: z.string().max(240).optional(),
  trasladoSiguiente: z
    .strictObject({
      modo: z.enum(["a pie", "metro", "bus", "tranvia", "tren", "taxi", "barco", "bici"]),
      minutos: z.number().int().min(1).max(120),
    })
    .optional(),
  fuentes: z.array(url).min(1),
});

const daySchema = z.strictObject({
  dia: z.number().int().min(1),
  titulo: z.string().max(60),
  paradas: z.array(stopSchema).min(3).max(8),
  excursion: z
    .strictObject({
      destino: z.string().max(60),
      modo: z.enum(["tren", "bus", "barco", "metro"]),
      minutosIda: z.number().int().min(15).max(120),
      porQue: z.string().min(40).max(240),
    })
    .optional(),
});

const planFileSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]+$/),
  titulo: z.string().min(5).max(60),
  ciudad: z.string().min(1),
  pais: z.string().regex(/^[A-Z]{2}$/),
  zonaHoraria: z.string().min(1),
  dias: z.number().int().min(1).max(7),
  resumen: z.string().min(80).max(400),
  paraQuien: z.string().max(160),
  categorias: z
    .array(z.enum(["escapadas", "gastronomia", "naturaleza", "cultura", "a-pie", "familia"]))
    .min(1),
  ritmo: z.enum(["tranquilo", "medio", "intenso"]),
  mejorEpoca: z.string().max(160),
  presupuestoDiaEur: z.number().int().min(0),
  consejos: z.array(z.string().max(280)).min(3).max(8),
  comprobadoEl: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  itinerario: z.array(daySchema).min(1),
});

type PlanJson = z.infer<typeof planFileSchema>;

/** Lee y comprueba todos los ficheros; si alguno falla, lanza con todos los problemas. */
function parseAll(files: PlanFile[]): PlanJson[] {
  const problems: string[] = [];
  const parsed: PlanJson[] = [];
  const seen = new Set<string>();
  for (const file of files) {
    const result = planFileSchema.safeParse(file.content);
    if (!result.success) {
      for (const issue of result.error.issues) {
        problems.push(`${file.name}: ${issue.path.join(".") || "(raíz)"}: ${issue.message}`);
      }
      continue;
    }
    const plan = result.data;
    if (`${plan.id}.json` !== file.name) {
      problems.push(`${file.name}: el id «${plan.id}» no coincide con el nombre del fichero`);
    }
    if (plan.itinerario.length !== plan.dias) {
      problems.push(
        `${file.name}: ${String(plan.itinerario.length)} días de itinerario y dias = ${String(plan.dias)}`,
      );
    }
    if (seen.has(plan.id)) problems.push(`${file.name}: el id «${plan.id}» está repetido`);
    seen.add(plan.id);
    parsed.push(plan);
  }
  if (problems.length > 0) {
    throw new Error(`Planes de partida no válidos, no se ha escrito nada:\n${problems.join("\n")}`);
  }
  return parsed;
}

/**
 * El linaje de cada parada del JSON en la versión anterior (`previous`), para que una versión
 * nueva del contenido siga siendo «la misma parada» para los viajes y lugares guardados que la usan.
 * Los JSON no llevan un id de parada, así que se casa así, siempre igual para el mismo contenido:
 * 1. por nombre exacto (la primera parada anterior aún sin casar con ese nombre), que sobrevive a
 *    reordenar paradas o días;
 * 2. si no, por día y posición en el día, si la parada anterior de ese sitio sigue sin casar (un
 *    nombre corregido en el mismo sitio).
 * Una parada que no casa empieza su propio linaje.
 */
function lineagesOf(json: PlanJson, previous: PlanVersion | null): (string | null)[][] {
  if (!previous) return json.itinerario.map((d) => d.paradas.map(() => null));
  const taken = new Set<string>();
  const before = previous.itinerary.flatMap((d) =>
    d.stops.map((s, position) => ({ day: d.day, position, name: s.name, lineage: lineageOf(s) })),
  );
  const out = json.itinerario.map((d) => d.paradas.map((): string | null => null));
  json.itinerario.forEach((d, i) => {
    d.paradas.forEach((s, j) => {
      const match = before.find((b) => !taken.has(b.lineage) && b.name === s.nombre);
      if (!match) return;
      taken.add(match.lineage);
      (out[i] as (string | null)[])[j] = match.lineage;
    });
  });
  json.itinerario.forEach((d, i) => {
    d.paradas.forEach((_, j) => {
      if ((out[i] as (string | null)[])[j] !== null) return;
      const match = before.find((b) => b.day === d.dia && b.position === j);
      if (!match || taken.has(match.lineage)) return;
      taken.add(match.lineage);
      (out[i] as (string | null)[])[j] = match.lineage;
    });
  });
  return out;
}

/** El JSON como contenido de versión; los ids de parada los pone `newId` y el linaje, `previous`. */
function versionOf(
  json: PlanJson,
  planId: string,
  version: number,
  newId: () => string,
  now: Date,
  previous: PlanVersion | null = null,
) {
  const lineages = lineagesOf(json, previous);
  const itinerary: PlanDay[] = json.itinerario.map((day, i) => ({
    day: day.dia,
    title: day.titulo,
    excursion: day.excursion
      ? {
          destination: day.excursion.destino,
          mode: day.excursion.modo,
          minutesOneWay: day.excursion.minutosIda,
          why: day.excursion.porQue,
        }
      : null,
    stops: day.paradas.map((s, j) => {
      const id = newId();
      return {
        id,
        time: s.hora,
        durationMinutes: s.duracionMin,
        name: s.nombre,
        kind: s.tipo,
        neighborhood: s.barrio,
        lat: s.lat,
        lng: s.lng,
        priceLevel: s.precio,
        isHiddenGem: s.rincon,
        whatToDo: s.queHacer,
        tip: s.consejo ?? null,
        travelToNext: s.trasladoSiguiente
          ? { mode: s.trasladoSiguiente.modo, minutes: s.trasladoSiguiente.minutos, note: null }
          : null,
        sources: s.fuentes,
        originStopId: lineages[i]?.[j] ?? id,
      };
    }),
  }));
  const result: PlanVersion = {
    planId,
    version,
    state: "published",
    title: json.titulo,
    city: json.ciudad,
    country: json.pais,
    timeZone: json.zonaHoraria,
    summary: json.resumen,
    forWhom: json.paraQuien,
    categories: json.categorias,
    pace: json.ritmo,
    bestTime: json.mejorEpoca,
    budgetPerDayEur: json.presupuestoDiaEur,
    tips: json.consejos,
    checkedOn: json.comprobadoEl,
    itinerary,
    createdAt: now,
    publishedAt: now,
  };
  return result;
}

/**
 * Lo que cuenta del contenido: sin ids de parada, versión ni fechas. Los objetos que Postgres guarda
 * como `jsonb` (excursión, traslado) pierden el orden de sus claves al leerse, así que aquí se
 * listan campo a campo.
 */
function contentKey(v: PlanVersion): string {
  return JSON.stringify([
    v.title,
    v.city,
    v.country,
    v.timeZone,
    v.summary,
    v.forWhom,
    v.categories,
    v.pace,
    v.bestTime,
    v.budgetPerDayEur,
    v.tips,
    v.checkedOn,
    v.itinerary.map((d) => [
      d.day,
      d.title,
      d.excursion && [
        d.excursion.destination,
        d.excursion.mode,
        d.excursion.minutesOneWay,
        d.excursion.why,
      ],
      d.stops.map((s) => [
        s.time,
        s.durationMinutes,
        s.name,
        s.kind,
        s.neighborhood,
        s.lat,
        s.lng,
        s.priceLevel,
        s.isHiddenGem,
        s.whatToDo,
        s.tip,
        s.travelToNext && [s.travelToNext.mode, s.travelToNext.minutes],
        s.sources,
      ]),
    ]),
  ]);
}

/**
 * Carga los planes de partida: crea los que faltan (autoría `app`, `slug` = id, publicados y
 * destacados) y, si el contenido de uno cambió, le añade una versión nueva ya publicada; la
 * anterior no se toca. Si el contenido no cambió, no escribe el plan. Comprueba todos los ficheros
 * antes de escribir: uno malo no deja nada a medias. De un plan que ya existe no se cambia el
 * estado, el destacado ni los usos (puede haberlo ocultado un revisor).
 */
export async function seedPlans(deps: SeedDeps, files: PlanFile[]): Promise<SeedResult> {
  const parsed = parseAll(files);
  const result: SeedResult = { created: 0, updated: 0, unchanged: 0 };
  for (const json of parsed) {
    const now = deps.now();
    const existing = await deps.plans.findBySlug(json.id);
    if (!existing) {
      const id = deps.newId();
      const plan: Plan = {
        id,
        authorKind: "app",
        authorProfileId: null,
        slug: json.id,
        status: "published",
        publishedVersion: 1,
        currentVersion: 1,
        featured: true,
        uses: 0,
        sourceTripId: null,
        createdAt: now,
        updatedAt: now,
      };
      await deps.plans.insert(plan, [versionOf(json, id, 1, deps.newId, now)]);
      await reindexPlan(deps, id);
      result.created++;
      continue;
    }
    // Un plan sin versión publicada se retiró a propósito (moderación): no se vuelve a publicar.
    if (existing.publishedVersion === null) {
      result.unchanged++;
      continue;
    }
    const published = await deps.plans.getVersion(existing.id, existing.publishedVersion);
    const candidate = versionOf(
      json,
      existing.id,
      existing.currentVersion + 1,
      deps.newId,
      now,
      published,
    );
    if (published && contentKey(published) === contentKey(candidate)) {
      // Sin cambios no se escribe, pero se deja el índice como el plan (es idempotente).
      await reindexPlan(deps, existing.id);
      result.unchanged++;
      continue;
    }
    await deps.plans.withTransaction(async (tx) => {
      const locked = await tx.findByIdForUpdate(existing.id);
      if (!locked) throw new Error(`El plan ${json.id} desapareció durante la carga`);
      const next = locked.currentVersion + 1;
      await tx.putVersion({ ...candidate, version: next });
      await tx.update({
        ...locked,
        publishedVersion: next,
        currentVersion: next,
        updatedAt: now,
      });
    });
    await reindexPlan(deps, existing.id);
    result.updated++;
  }
  return result;
}
