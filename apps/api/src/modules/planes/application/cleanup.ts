import type { DataExportRegistry } from "../../../platform/data-export.js";
import type { EventBus } from "../../../platform/events.js";
import type { Logger } from "../../../platform/observability.js";
import type { AccountDeleted } from "../../identidad/index.js";
import type { PlanRepository } from "./plan-repository.js";
import type { PlanMediaWriter } from "./ports.js";
import type { SearchIndex } from "./search-index.js";

export type PlanesAccountDeps = {
  plans: PlanRepository;
  search: SearchIndex;
  media: Pick<PlanMediaWriter, "deletePlan">;
  events: EventBus;
  dataExport: DataExportRegistry;
  logger: Pick<Logger, "error">;
};

/**
 * Borra todo lo que una cuenta tiene en `planes`: sus planes (filas, versiones, borradores,
 * revisiones, usos, índice de búsqueda y ficheros) y su fila de revisor. Las paradas que otras
 * personas copiaron a sus viajes se quedan: son suyas y solo guardan de dónde salieron.
 */
export async function deleteAccountPlans(
  deps: Pick<PlanesAccountDeps, "plans" | "search" | "media">,
  profileId: string,
): Promise<void> {
  for (const plan of await deps.plans.listByAuthor(profileId)) {
    // El plan sale de la búsqueda antes que de la base y los ficheros, lo último: así nada que se
    // pueda encontrar apunta a un plan que ya no está.
    await deps.search.remove(plan.id);
    await deps.plans.deletePlan(plan.id);
    await deps.media.deletePlan(plan.id);
  }
  await deps.plans.deleteReviewer(profileId);
}

/** Mis planes con su última versión (los datos que la persona escribió; nunca ficheros ni índices). */
export async function exportMyPlans(
  deps: Pick<PlanesAccountDeps, "plans">,
  profileId: string,
): Promise<unknown> {
  const out: unknown[] = [];
  for (const plan of await deps.plans.listByAuthor(profileId)) {
    const version = await deps.plans.getVersion(plan.id, plan.currentVersion);
    const draft = version ? null : await deps.plans.getDraft(plan.id, plan.currentVersion);
    const review = await deps.plans.latestReview(plan.id, plan.currentVersion);
    out.push({
      id: plan.id,
      status: plan.status,
      publishedVersion: plan.publishedVersion,
      currentVersion: plan.currentVersion,
      featured: plan.featured,
      uses: plan.uses,
      sourceTripId: plan.sourceTripId,
      createdAt: plan.createdAt,
      latestVersion: version
        ? {
            state: version.state,
            title: version.title,
            city: version.city,
            country: version.country,
            summary: version.summary,
            forWhom: version.forWhom,
            categories: version.categories,
            pace: version.pace,
            bestTime: version.bestTime,
            budgetPerDayEur: version.budgetPerDayEur,
            tips: version.tips,
            itinerary: version.itinerary,
          }
        : draft
          ? {
              state: "draft",
              ...draft.details,
              city: draft.city,
              country: draft.country,
              itinerary: draft.itinerary.map((d) => ({
                ...d,
                stops: d.stops.map((stop) => ({ ...stop, sourceStopId: undefined })),
              })),
            }
          : null,
      review: review
        ? {
            decision: review.decision,
            reasons: review.reasons,
            note: review.note,
            at: review.createdAt,
          }
        : null,
    });
  }
  return { plans: out };
}

/** Engancha el borrado de cuenta y la sección `planes` de la descarga de datos. */
export function registerPlanesAccount(deps: PlanesAccountDeps): void {
  deps.dataExport.register("planes", ({ profileId }) => exportMyPlans(deps, profileId));
  // El bus es síncrono y un error convertiría en un 500 un borrado de cuenta ya confirmado.
  deps.events.subscribe<AccountDeleted>("identidad.AccountDeleted", async (event) => {
    try {
      await deleteAccountPlans(deps, event.profileId);
    } catch (error) {
      deps.logger.error("planes: identidad.AccountDeleted handler failed", {
        name: error instanceof Error ? error.name : typeof error,
      });
    }
  });
}
