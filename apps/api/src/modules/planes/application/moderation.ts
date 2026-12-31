import type { DomainEvent } from "@app/shared";
import type { EventBus } from "../../../platform/events.js";
import type { Logger } from "../../../platform/observability.js";
import { isPublic, type Plan } from "../domain/plan.js";
import type { PlanRepository } from "./plan-repository.js";
import type { PlanMediaWriter } from "./ports.js";
import { reindexPlan } from "./reindex.js";
import type { SearchIndex } from "./search-index.js";

/**
 * Lo que la moderación (tarea 5, por `ModerationTargets`) y el borrado de cuentas (tarea 7) hacen
 * en `planes`. Son las únicas acciones que tocan una versión ya aprobada, y solo para quitar fotos
 * (filas de `plan_media` y sus ficheros), sin pasar otra vez por revisión.
 */
export type ModerationDeps = {
  plans: PlanRepository;
  search: SearchIndex;
  media: Pick<PlanMediaWriter, "listForPlan" | "removeMany" | "listBySources">;
  /** Para lo que falla en un plan y no debe impedir seguir con los demás. */
  errorReporter: { capture(error: unknown): void };
  now(): Date;
};

/** Lo que necesita el aviso al autor: a quién y qué plan. */
export type TouchedPlan = { authorProfileId: string | null; title: string };

/** El título que ve el público (el de la versión publicada) o, si no hay, el de la versión en curso. */
async function titleOf(plans: PlanRepository, plan: Plan): Promise<string> {
  const shown = plan.publishedVersion ?? plan.currentVersion;
  const version = await plans.getVersion(plan.id, shown);
  if (version) return version.title;
  return (await plans.getDraft(plan.id, shown))?.details.title ?? "";
}

/**
 * Retira un plan publicado: estado `removed`, fuera de Descubrir, Buscar y el perfil. Su autor no
 * lo puede volver a mostrar; vuelve con una versión nueva aprobada, enviada después de la retirada:
 * una versión que ya estaba en revisión vuelve a borrador (podía llevar lo denunciado). Quien lo
 * guardó lo sigue viendo con el aviso. `null` si el plan no existe o nunca se publicó.
 */
export async function removePlan(
  deps: ModerationDeps,
  planId: string,
  reason: string,
): Promise<TouchedPlan | null> {
  const now = deps.now();
  const removed = await deps.plans.withTransaction(async (tx) => {
    const locked = await tx.findByIdForUpdate(planId);
    if (!locked || locked.publishedVersion === null) return null;
    const pending = await tx.getVersion(planId, locked.currentVersion);
    if (pending?.state === "in_review") await tx.putVersion({ ...pending, state: "draft" });
    const next: Plan = {
      ...locked,
      status: "removed",
      removedAt: now,
      removedReason: reason,
      hiddenAt: null,
      updatedAt: now,
    };
    await tx.update(next);
    return next;
  });
  if (!removed) return null;
  await reindexPlan(deps, planId);
  return { authorProfileId: removed.authorProfileId, title: await titleOf(deps.plans, removed) };
}

/** La foto o el vídeo del viaje del que sale un medio del plan (copia o difuminada), si lo hay. */
const originOf = (row: { sourceMediaId: string | null; blurredFrom: string | null }) =>
  row.sourceMediaId ?? row.blurredFrom;

/**
 * Quita del borrador de la versión en curso (si no es la publicada) lo que ya no existe: los medios
 * borrados y lo elegido del viaje de una foto bloqueada. Cambia `updatedAt`: otro dispositivo que
 * guarde con el `If-Match` de antes recibe 412 y recarga.
 */
async function pruneCurrentDraft(
  deps: ModerationDeps,
  plan: Plan,
  removedIds: Set<string>,
  origins: Set<string>,
): Promise<void> {
  if (plan.currentVersion === plan.publishedVersion) return;
  const draft = await deps.plans.getDraft(plan.id, plan.currentVersion);
  if (!draft) return;
  const selection = draft.selection.filter((s) =>
    s.source.kind === "plan" ? !removedIds.has(s.source.mediaId) : !origins.has(s.source.mediaId),
  );
  if (selection.length === draft.selection.length) return;
  await deps.plans.saveDraft({ ...draft, selection, updatedAt: deps.now() });
}

/**
 * Quita de un plan los medios que salen de esas fotos del viaje, en todas sus versiones (la
 * publicada y la en curso), filas y ficheros, y las bloquea: una versión nueva no las puede volver
 * a copiar. Devuelve cuántas fotos del viaje distintas se quitaron.
 */
async function removeOrigins(
  deps: ModerationDeps,
  plan: Plan,
  rows: { id: string; version: number; sourceMediaId: string | null; blurredFrom: string | null }[],
  origins: Set<string>,
): Promise<number> {
  // Primero el bloqueo: un envío a la vez ya no puede volver a meterlas.
  if (origins.size > 0) await deps.plans.blockMedia(plan.id, [...origins]);
  const byVersion = new Map<number, string[]>();
  for (const r of rows) byVersion.set(r.version, [...(byVersion.get(r.version) ?? []), r.id]);
  for (const [version, ids] of byVersion) await deps.media.removeMany(plan.id, version, ids);
  await pruneCurrentDraft(deps, plan, new Set(rows.map((r) => r.id)), origins);
  await reindexPlan(deps, plan.id);
  return origins.size;
}

/**
 * Quita una foto o un vídeo de un plan (la moderación, «Ocultar» sobre un medio): sale de la versión
 * publicada y de la versión en curso, con las demás copias de la misma foto del viaje, y esa foto
 * queda bloqueada para el plan. Un medio que no sale de ninguna foto del viaje (una foto nueva) se
 * quita solo. `null` si el plan o el medio no existen. `reason` lo usa el aviso (tarea 5): aquí no
 * se guarda.
 */
export async function removePlanMedia(
  deps: ModerationDeps,
  planId: string,
  mediaId: string,
  // Firma común con `removePlan` (`ModerationTargets`, tarea 5): el motivo va en el aviso al autor,
  // que manda quien llama; la foto quitada no lo guarda.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  reason: string,
): Promise<TouchedPlan | null> {
  const plan = await deps.plans.findById(planId);
  if (!plan || plan.publishedVersion === null) return null;
  const versions = [...new Set([plan.publishedVersion, plan.currentVersion])];
  const all = (
    await Promise.all(
      versions.map(async (version) =>
        (await deps.media.listForPlan(planId, version)).map((m) => ({ ...m, version })),
      ),
    )
  ).flat();
  const target = all.find((m) => m.id === mediaId);
  if (!target) return null;
  const origin = originOf(target);
  const doomed =
    origin === null ? [target] : all.filter((m) => m.id === mediaId || originOf(m) === origin);
  await removeOrigins(deps, plan, doomed, new Set(origin === null ? [] : [origin]));
  return { authorProfileId: plan.authorProfileId, title: await titleOf(deps.plans, plan) };
}

/**
 * Quita de todos los planes las copias (y difuminadas) de esas fotos del viaje, también de las
 * versiones aprobadas, y las bloquea en cada plan: lo usa el borrado de una cuenta con sus fotos
 * copiadas en planes de otras personas. Devuelve cada plan tocado con cuántas fotos perdió.
 */
export async function removeMediaBySource(
  deps: ModerationDeps,
  sourceMediaIds: string[],
): Promise<(TouchedPlan & { planId: string; removed: number })[]> {
  if (sourceMediaIds.length === 0) return [];
  const wanted = new Set(sourceMediaIds);
  const rows = await deps.media.listBySources(sourceMediaIds);
  const byPlan = new Map<string, typeof rows>();
  for (const r of rows) byPlan.set(r.planId, [...(byPlan.get(r.planId) ?? []), r]);
  const touched: (TouchedPlan & { planId: string; removed: number })[] = [];
  for (const [planId, planRows] of byPlan) {
    try {
      const plan = await deps.plans.findById(planId);
      if (!plan) continue;
      const origins = new Set(
        planRows.flatMap((r) =>
          [r.sourceMediaId, r.blurredFrom].filter(
            (id): id is string => id !== null && wanted.has(id),
          ),
        ),
      );
      const removed = await removeOrigins(deps, plan, planRows, origins);
      touched.push({
        planId,
        authorProfileId: plan.authorProfileId,
        title: await titleOf(deps.plans, plan),
        removed,
      });
    } catch (error) {
      deps.errorReporter.capture(error);
    }
  }
  return touched;
}

/** Quita «Plan probado» de un plan (la moderación). `false` si no existe o no la tenía. */
export async function revokeBadge(deps: ModerationDeps, planId: string): Promise<boolean> {
  const now = deps.now();
  const revoked = await deps.plans.withTransaction(async (tx) => {
    const locked = await tx.findByIdForUpdate(planId);
    if (locked?.verified !== true) return false;
    await tx.update({
      ...locked,
      verified: false,
      verifiedBy: null,
      verifiedAt: null,
      updatedAt: now,
    });
    return true;
  });
  if (revoked) await reindexPlan(deps, planId);
  return revoked;
}

/** Lo que `planes` necesita de `comunidad.PlanRatingChanged` (`planes` no importa `comunidad`). */
export type PlanRatingChangedEvent = DomainEvent & {
  type: "comunidad.PlanRatingChanged";
  planId: string;
  average: number | null;
  count: number;
};

/**
 * Guarda la copia de la nota y reindexa. Confía en el evento y no relee nada: `comunidad` toma su
 * `occurredAt` con el plan reservado, así que dos notas del mismo plan van en orden aunque se
 * publiquen al revés, y la que llega tarde se ignora. Un plan que no existe, también.
 */
export async function applyRating(
  deps: Pick<ModerationDeps, "plans" | "search">,
  event: Pick<PlanRatingChangedEvent, "planId" | "average" | "count" | "occurredAt">,
): Promise<void> {
  const applied = await deps.plans.setRating(
    event.planId,
    event.average,
    event.count,
    event.occurredAt,
  );
  if (!applied) return;
  await reindexPlan(deps, event.planId);
}

/**
 * La nota de un creador: la media de las notas de sus planes visibles, ponderada por el número de
 * reseñas de cada uno; `null` sin reseñas.
 */
export async function creatorRating(
  deps: Pick<ModerationDeps, "plans">,
  profileId: string,
): Promise<{ average: number | null; count: number }> {
  let count = 0;
  let sum = 0;
  for (const plan of await deps.plans.listByAuthor(profileId)) {
    const n = plan.ratingCount ?? 0;
    const average = plan.ratingAvg ?? null;
    if (!isPublic(plan) || n === 0 || average === null) continue;
    count += n;
    sum += average * n;
  }
  return { average: count === 0 ? null : sum / count, count };
}

/** Escucha la nota de `comunidad`. El bus es síncrono: un fallo se registra, nunca rompe la reseña. */
export function registerPlanesCommunity(deps: {
  plans: PlanRepository;
  search: SearchIndex;
  events: EventBus;
  logger: Pick<Logger, "error">;
}): void {
  deps.events.subscribe<PlanRatingChangedEvent>("comunidad.PlanRatingChanged", async (event) => {
    try {
      await applyRating(deps, event);
    } catch (error) {
      deps.logger.error("planes: comunidad.PlanRatingChanged handler failed", {
        name: error instanceof Error ? error.name : typeof error,
      });
    }
  });
}
