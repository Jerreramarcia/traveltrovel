import type { StopNotice as StopNoticeView, StopNoticeInput } from "@app/contracts";
import { DomainError } from "@app/shared";
import { canReview } from "../domain/eligibility.js";
import { normalizeStopNotice, type StopNotice, type StopNoticeCreated } from "../domain/report.js";
import { DAY_MS, type ModerationUseCaseDeps } from "./report-use-cases.js";

/** Tope diario de avisos de cambio por perfil, contado en la base (además del límite por minuto). */
export const STOP_NOTICES_PER_DAY = 30;

const notFound = () => new DomainError("NOT_FOUND", "No encontrado", 404);

/**
 * «Avisar de un cambio» en una parada de un plan público. Solo quien puede reseñar el plan (la
 * misma regla, `canReview`), aunque ya lo haya reseñado. Avisa al creador; nunca le dice quién.
 */
export async function createStopNotice(
  deps: Pick<
    ModerationUseCaseDeps,
    "reports" | "plans" | "eligibility" | "stops" | "events" | "newId" | "now"
  >,
  profileId: string,
  planId: string,
  stopId: string,
  input: StopNoticeInput,
): Promise<StopNoticeView> {
  const clean = normalizeStopNotice(input);
  const facts = await deps.plans.of(planId);
  if (!facts?.visible) throw notFound();
  const stopName = await deps.stops.nameOf(planId, stopId);
  if (stopName === null) throw notFound();
  const now = deps.now();
  const trips = await deps.eligibility.tripsFor(profileId, planId);
  if (!canReview(trips, now.getTime(), facts.authorProfileId === profileId).allowed) {
    throw new DomainError("FORBIDDEN", "Solo pueden avisar quienes viajaron con este plan", 403);
  }
  const since = new Date(now.getTime() - DAY_MS);
  if ((await deps.reports.countStopNoticesSince(profileId, since)) >= STOP_NOTICES_PER_DAY) {
    throw new DomainError("RATE_LIMITED", "Demasiados avisos hoy", 429);
  }
  const notice: StopNotice = {
    id: deps.newId(),
    planId,
    stopId,
    profileId,
    ...clean,
    createdAt: now,
  };
  await deps.reports.insertStopNotice(notice);
  if (facts.authorProfileId !== null) {
    const event: StopNoticeCreated = {
      type: "comunidad.StopNoticeCreated",
      occurredAt: deps.now(),
      planId,
      stopId,
      planAuthorProfileId: facts.authorProfileId,
      planTitle: facts.title,
      stopName,
      kind: clean.kind,
      text: clean.text,
    };
    await deps.events.publish(event);
  }
  return {
    id: notice.id,
    planId,
    stopId,
    kind: notice.kind,
    text: notice.text,
    createdAt: now.toISOString(),
  };
}
