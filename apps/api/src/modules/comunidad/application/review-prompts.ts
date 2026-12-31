import { addDays } from "@app/shared";
import type { EventBus } from "../../../platform/events.js";
import { canReview, localDate, type TripRole } from "../domain/eligibility.js";
import type { ReviewPromptDue } from "../domain/review.js";
import type { PlanFacts } from "./ports.js";
import type { ReviewRepository } from "./review-repository.js";

/** «¿Qué tal fue?» sale hasta 7 días después del último día del viaje; luego ya no. */
export const REVIEW_PROMPT_WINDOW_DAYS = 7;

/**
 * Un viaje que usó un plan («Usar este plan», `planes.plan_uses`), con sus fechas, su zona horaria y
 * sus miembros con cuenta (también los que salieron), con su rol y cuándo salieron (ISO).
 */
export type EndedPlanTrip = {
  tripId: string;
  planId: string;
  /** `YYYY-MM-DD`, en `timeZone`. */
  startDate: string;
  endDate: string;
  timeZone: string;
  members: { profileId: string; role: TripRole; leftAt: string | null }[];
};

/**
 * Puerto que compone `app.ts` con `viajes` (fechas y zona horaria), `planes` (`plan_uses`) y `grupo`
 * (miembros, rol y `leftAt`): un `EndedPlanTrip` por viaje y plan usado, de los viajes cuyo `endDate`
 * está entre `fromDate` y `untilDate` (los dos incluidos).
 */
export interface EndedPlanTrips {
  since(fromDate: string, untilDate: string): Promise<EndedPlanTrip[]>;
}

export type ReviewPromptDeps = {
  endedTrips: EndedPlanTrips;
  plans: PlanFacts;
  repo: Pick<
    ReviewRepository,
    "findByAuthor" | "hasCreated" | "claimReviewPrompt" | "listPrompted"
  >;
  events: EventBus;
};

/**
 * «¿Qué tal fue <plan>?» (spec §2.2.2), lo llama el cron cada hora. Por cada viaje con un plan que
 * acabó antes de hoy y hace 7 días o menos (los dos en la zona horaria del viaje), pregunta una vez a
 * cada miembro que puede reseñar el plan (`canReview`) y aún no lo ha reseñado. Devuelve cuántos
 * avisos salieron.
 */
export async function sendReviewPrompts(deps: ReviewPromptDeps, now: Date): Promise<number> {
  // Las fechas locales van como mucho un día por delante o por detrás de la de UTC: se pide un margen
  // de un día y luego se filtra en la zona de cada viaje.
  const utcToday = now.toISOString().slice(0, 10);
  const trips = await deps.endedTrips.since(
    addDays(utcToday, -(REVIEW_PROMPT_WINDOW_DAYS + 1)),
    utcToday,
  );
  let sent = 0;
  for (const trip of trips) {
    const today = localDate(now.getTime(), trip.timeZone);
    if (trip.endDate >= today || trip.endDate < addDays(today, -REVIEW_PROMPT_WINDOW_DAYS))
      continue;
    // Un plan que ya no se ve (oculto, retirado, borrado) no se puede reseñar.
    const facts = await deps.plans.of(trip.planId);
    if (!facts?.visible) continue;
    const asked = new Set(await deps.repo.listPrompted(trip.tripId, trip.planId));
    for (const member of trip.members) {
      if (asked.has(member.profileId)) continue;
      const eligibility = canReview(
        [
          {
            tripId: trip.tripId,
            startDate: trip.startDate,
            endDate: trip.endDate,
            timeZone: trip.timeZone,
            role: member.role,
            leftAt: member.leftAt,
            planVersion: null,
          },
        ],
        now.getTime(),
        facts.authorProfileId === member.profileId,
      );
      if (!eligibility.allowed) continue;
      // Ya la escribió (aunque la borrase después, o esté oculta): no se le pregunta.
      if (
        (await deps.repo.findByAuthor(trip.planId, member.profileId)) ||
        (await deps.repo.hasCreated(member.profileId, trip.planId))
      ) {
        continue;
      }
      const claimed = await deps.repo.claimReviewPrompt({
        tripId: trip.tripId,
        planId: trip.planId,
        profileId: member.profileId,
        sentAt: now,
      });
      if (!claimed) continue;
      const event: ReviewPromptDue = {
        type: "comunidad.ReviewPromptDue",
        occurredAt: now,
        profileId: member.profileId,
        planId: trip.planId,
        planTitle: facts.title,
        tripId: trip.tripId,
      };
      await deps.events.publish(event);
      sent++;
    }
  }
  return sent;
}
