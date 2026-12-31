import type { DataExportRegistry } from "../../../platform/data-export.js";
import type { EventBus } from "../../../platform/events.js";
import type { Logger } from "../../../platform/observability.js";
import type { DomainEvent } from "@app/shared";
import type { AccountDeleted } from "../../identidad/index.js";
import type { MediaRemovedAccountDeleted, PlanDeleted } from "../domain/events.js";
import { removeMediaBySource, type ModerationDeps } from "./moderation.js";
import type { PlanRepository } from "./plan-repository.js";
import type { PlanMediaWriter, UploadedMedia } from "./ports.js";
import type { SearchIndex } from "./search-index.js";

/** Lo que `planes` necesita de `viajes.TripDeleted` (`planes` no importa `viajes`). */
export type TripDeletedEvent = DomainEvent & { type: "viajes.TripDeleted"; tripId: string };

export type PlanesAccountDeps = {
  plans: PlanRepository;
  search: SearchIndex;
  media: Pick<PlanMediaWriter, "deletePlan">;
  /** Para lo que falla en un plan y no debe impedir borrar los demás. */
  errorReporter: { capture(error: unknown): void };
  /** Puerto de `viajes`: borra el nombre del autor de los viajes que usaron esos planes. */
  tripAuthors: { anonymizePlanAuthor(planIds: string[]): Promise<void> };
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
  deps: Pick<PlanesAccountDeps, "plans" | "search" | "media" | "tripAuthors" | "errorReporter"> & {
    events: Pick<EventBus, "publish">;
  },
  profileId: string,
): Promise<void> {
  const mine = await deps.plans.listByAuthor(profileId);
  // Antes de borrar nada: los viajes que usaron estos planes guardan el nombre del autor.
  await deps.tripAuthors.anonymizePlanAuthor(mine.map((p) => p.id));
  for (const plan of mine) {
    try {
      // Lo que se encuentra sale primero (búsqueda y filas); los ficheros, lo último: un fallo de
      // R2 deja ficheros sueltos, nunca un plan publicado de una cuenta borrada.
      await deps.search.remove(plan.id);
      await deps.plans.deletePlan(plan.id);
      // `comunidad` borra sus reseñas, con sus fotos, y sus «¿Qué tal fue?». Nada más borrar las
      // filas: un fallo de R2 después no deja sus reseñas sin anunciar.
      const deleted: PlanDeleted = {
        type: "planes.PlanDeleted",
        occurredAt: new Date(),
        planId: plan.id,
      };
      await deps.events.publish(deleted);
      await deps.media.deletePlan(plan.id);
    } catch (error) {
      deps.errorReporter.capture(error);
    }
  }
  await deps.plans.deleteReviewer(profileId);
  await deps.plans.deleteUseRequests(profileId);
}

export type AccountMediaDeps = ModerationDeps & {
  uploaded: UploadedMedia;
  events: Pick<EventBus, "publish">;
};

/**
 * Quita de todos los planes (también de sus versiones aprobadas, filas y ficheros) las copias de las
 * fotos y los vídeos que subió la cuenta, y avisa al autor de cada plan de otra persona con cuántas
 * fueron. El plan sigue publicado y no vuelve a revisión. En los planes de la propia cuenta no se
 * avisa: se borran después con ella.
 */
export async function removeAccountMedia(deps: AccountMediaDeps, profileId: string): Promise<void> {
  const ids = await deps.uploaded.idsOf(profileId);
  for (const touched of await removeMediaBySource(deps, ids)) {
    if (touched.removed === 0) continue;
    if (touched.authorProfileId === null || touched.authorProfileId === profileId) continue;
    const event: MediaRemovedAccountDeleted = {
      type: "planes.MediaRemovedAccountDeleted",
      occurredAt: deps.now(),
      planId: touched.planId,
      planTitle: touched.title,
      authorProfileId: touched.authorProfileId,
      removed: touched.removed,
    };
    await deps.events.publish(event);
  }
}

/**
 * Engancha `removeAccountMedia` al borrado de cuenta. Tiene que suscribirse antes que `medios` (que
 * olvida quién subió cada foto) y que `grupo` (que borra los viajes que se quedan sin nadie, con sus
 * fotos): el bus es síncrono y llama en orden de suscripción. Lo fija `app.ts`.
 */
export function registerPlanesAccountMedia(
  deps: AccountMediaDeps & { events: EventBus; logger: Pick<Logger, "error"> },
): void {
  deps.events.subscribe<AccountDeleted>("identidad.AccountDeleted", async (event) => {
    try {
      await removeAccountMedia(deps, event.profileId);
    } catch (error) {
      // El bus es síncrono y un error convertiría en un 500 un borrado ya confirmado.
      deps.logger.error(
        "planes: identidad.AccountDeleted (fotos en planes de otros) handler failed",
        {
          name: error instanceof Error ? error.name : typeof error,
        },
      );
    }
  });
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

/**
 * Engancha el borrado de cuenta, el de viaje (sus filas de `plan_uses`, sin bajar `uses`) y la
 * sección `planes` de la descarga de datos.
 */
export function registerPlanesAccount(deps: PlanesAccountDeps): void {
  deps.dataExport.register("planes", ({ profileId }) => exportMyPlans(deps, profileId));
  // El bus es síncrono y un error convertiría en un 500 un borrado ya confirmado.
  const safely = <E extends AccountDeleted | TripDeletedEvent>(
    type: E["type"],
    handle: (e: E) => Promise<void>,
  ) => {
    deps.events.subscribe<E>(type, async (event) => {
      try {
        await handle(event);
      } catch (error) {
        deps.logger.error(`planes: ${type} handler failed`, {
          name: error instanceof Error ? error.name : typeof error,
        });
      }
    });
  };
  safely<AccountDeleted>("identidad.AccountDeleted", (e) => deleteAccountPlans(deps, e.profileId));
  safely<TripDeletedEvent>("viajes.TripDeleted", (e) => deps.plans.deleteTripUses(e.tripId));
}
