import type { DomainEvent } from "@app/shared";
import type { DataExportRegistry } from "../../../platform/data-export.js";
import type { EventBus } from "../../../platform/events.js";
import type { Logger } from "../../../platform/observability.js";
import type { Review } from "../domain/review.js";
import type { ReviewMediaStore } from "./ports.js";
import type { ReportRepository } from "./report-repository.js";
import type { ReviewRepository } from "./review-repository.js";
import { publishRating, ratingIn } from "./review-use-cases.js";

/** Lo que `comunidad` necesita de `identidad.AccountDeleted` (`comunidad` no importa `identidad`). */
export type AccountDeletedEvent = DomainEvent & {
  type: "identidad.AccountDeleted";
  profileId: string;
};

/** Lo que `comunidad` necesita de `planes.PlanDeleted` (`comunidad` no importa `planes`). */
export type PlanDeletedEvent = DomainEvent & { type: "planes.PlanDeleted"; planId: string };

export type ComunidadAccountDeps = {
  repo: ReviewRepository;
  reports: ReportRepository;
  media: Pick<ReviewMediaStore, "deleteForReview" | "discardUpload">;
  events: Pick<EventBus, "publish">;
  now(): Date;
};

/**
 * Más allá de cualquier subida: todas las fotos subidas y sin usar, sean de cuando sean. Una fecha
 * que Postgres sabe leer (la de `new Date(8.64e15)`, con año de seis cifras, no).
 */
const END_OF_TIME = new Date("9999-12-31T23:59:59.999Z");

/**
 * Borra una reseña de una cuenta que se borra, esté visible u oculta: fila y filas de sus fotos con
 * el plan reservado, y luego sus ficheros. Solo una visible contaba en la nota: entonces se
 * recalcula en la misma transacción y se publica.
 */
async function deleteOne(deps: ComunidadAccountDeps, review: Review): Promise<void> {
  const outcome = await deps.repo.withTransaction(async (tx) => {
    await tx.lockPlan(review.planId);
    const deleted = await tx.deleteAny(review.id);
    if (!deleted) return { kind: "gone" as const };
    if (deleted.status !== "visible") return { kind: "uncounted" as const };
    return { kind: "counted" as const, rating: await ratingIn(deps, tx, review.planId) };
  });
  if (outcome.kind === "gone") return;
  await deps.media.deleteForReview(review.id);
  if (outcome.kind === "counted") await publishRating(deps, review.planId, outcome.rating);
}

/**
 * Borra todo lo que una cuenta tiene en `comunidad` (spec §2.7): sus reseñas con sus fotos (las
 * notas se recalculan), sus denuncias, sus avisos de cambio, sus fotos subidas sin usar, su registro
 * de reseñas y de «¿Qué tal fue?», y los creadores ocultos en los dos sentidos. Una reseña que falla
 * no frena lo demás: el primer error sale al final.
 */
export async function deleteAccountCommunity(
  deps: ComunidadAccountDeps,
  profileId: string,
): Promise<void> {
  let failure: { error: unknown } | null = null;
  try {
    for (const review of await deps.repo.listByAuthor(profileId)) {
      try {
        await deleteOne(deps, review);
      } catch (error) {
        failure ??= { error };
      }
    }
  } finally {
    // Primero las filas y luego los ficheros: un fichero sin fila no se sirve nunca.
    const pending = await deps.repo.listPendingBefore(profileId, END_OF_TIME);
    await deps.repo.forgetProfile(profileId);
    await deps.reports.forgetProfile(profileId);
    for (const m of pending) await deps.media.discardUpload(profileId, m.id);
  }
  if (failure) throw failure.error;
}

/**
 * Borra las reseñas de un plan borrado, con sus fotos (filas y ficheros), y sus «¿Qué tal fue?». La
 * nota no se publica: el plan ya no existe.
 */
export async function deletePlanReviews(
  deps: Pick<ComunidadAccountDeps, "repo" | "media">,
  planId: string,
): Promise<void> {
  const ids = await deps.repo.withTransaction(async (tx) => {
    await tx.lockPlan(planId);
    return tx.deletePlan(planId);
  });
  for (const id of ids) await deps.media.deleteForReview(id);
}

/**
 * La sección `comunidad` de «Descargar mis datos» (spec §2.7.3): mis reseñas, mis denuncias (motivo,
 * cosa y fecha) y los creadores que he ocultado. Nunca lleva quién más denunció ni quién decidió.
 */
export async function exportCommunity(
  deps: Pick<ComunidadAccountDeps, "repo" | "reports">,
  profileId: string,
): Promise<unknown> {
  const reviews = await deps.repo.listByAuthor(profileId);
  const media = await deps.repo.listMedia(reviews.map((r) => r.id));
  const reports = await deps.reports.listByReporter(profileId);
  const hidden = await deps.repo.listHiddenCreators(profileId);
  return {
    reviews: reviews.map((r) => ({
      id: r.id,
      planId: r.planId,
      tripId: r.tripId,
      stars: r.stars,
      tags: r.tags,
      text: r.text,
      status: r.status,
      photos: media.filter((m) => m.reviewId === r.id).length,
      createdAt: r.createdAt.toISOString(),
      editedAt: r.editedAt?.toISOString() ?? null,
    })),
    reports: reports.map((r) => ({
      targetType: r.targetType,
      targetId: r.targetId,
      planId: r.planId,
      reason: r.reason,
      text: r.text,
      status: r.status,
      createdAt: r.createdAt.toISOString(),
    })),
    hiddenCreators: hidden.map((h) => ({
      profileId: h.profileId,
      createdAt: h.createdAt.toISOString(),
    })),
  };
}

/**
 * Engancha el borrado de cuenta, el de un plan (`planes.PlanDeleted`) y la sección `comunidad` de
 * la descarga de datos.
 */
export function registerComunidadAccount(
  deps: Omit<ComunidadAccountDeps, "events"> & {
    events: EventBus;
    dataExport: DataExportRegistry;
    logger: Pick<Logger, "error">;
  },
): void {
  deps.dataExport.register("comunidad", ({ profileId }) => exportCommunity(deps, profileId));
  // El bus es síncrono y un error convertiría en un 500 un borrado ya confirmado.
  const safely = <E extends AccountDeletedEvent | PlanDeletedEvent>(
    type: E["type"],
    handle: (e: E) => Promise<void>,
  ) => {
    deps.events.subscribe<E>(type, async (event) => {
      try {
        await handle(event);
      } catch (error) {
        deps.logger.error(`comunidad: ${type} handler failed`, {
          name: error instanceof Error ? error.name : typeof error,
        });
      }
    });
  };
  safely<AccountDeletedEvent>("identidad.AccountDeleted", (e) =>
    deleteAccountCommunity(deps, e.profileId),
  );
  safely<PlanDeletedEvent>("planes.PlanDeleted", (e) => deletePlanReviews(deps, e.planId));
}
