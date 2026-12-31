import { isPublic, lineageOf } from "../domain/plan.js";
import type { PlanRepository } from "./plan-repository.js";
import { publishedMediaOf, type PublicPlanDeps } from "./public-use-cases.js";

type Deps = { plans: Pick<PlanRepository, "findById" | "getVersion" | "listPlansUsedInTrip"> };

/**
 * Lo que `comunidad` necesita de un plan (su puerto `PlanFacts`, sin importarlo): autor, si entra
 * en la lectura pública, título y versión publicada. El título es el de la versión publicada o, si
 * aún no hay, el de la versión en curso. `null` si el plan no existe.
 */
export async function planFacts(
  deps: Deps,
  planId: string,
): Promise<{
  authorProfileId: string | null;
  visible: boolean;
  title: string;
  publishedVersion: number | null;
} | null> {
  const plan = await deps.plans.findById(planId);
  if (!plan) return null;
  const version = await deps.plans.getVersion(
    plan.id,
    plan.publishedVersion ?? plan.currentVersion,
  );
  return {
    authorProfileId: plan.authorProfileId,
    visible: isPublic(plan),
    title: version?.title ?? "",
    publishedVersion: plan.publishedVersion,
  };
}

/** Los planes que usó un viaje («Usar este plan»), para el puerto `ReviewEligibility`. */
export function plansUsedInTrip(deps: Deps, tripId: string): Promise<string[]> {
  return deps.plans.listPlansUsedInTrip(tripId);
}

/**
 * El nombre de una parada de la versión publicada (por su id o por su linaje, como la guardan los
 * viajes y los lugares), para «Avisar de un cambio». `null` si el plan no está publicado o no la tiene.
 */
export async function planStopName(
  deps: { plans: Pick<PlanRepository, "findById" | "getVersion"> },
  planId: string,
  stopId: string,
): Promise<string | null> {
  const plan = await deps.plans.findById(planId);
  if (plan?.publishedVersion == null) return null;
  const version = await deps.plans.getVersion(planId, plan.publishedVersion);
  const stop = version?.itinerary
    .flatMap((d) => d.stops)
    .find((s) => s.id === stopId || lineageOf(s) === stopId);
  return stop?.name ?? null;
}

/** ¿Se enseña ese medio en la versión publicada del plan? Para denunciar una foto o un vídeo. */
export async function planHasMedia(
  deps: Pick<PublicPlanDeps, "plans" | "media">,
  planId: string,
  mediaId: string,
): Promise<boolean> {
  const plan = await deps.plans.findById(planId);
  if (plan?.publishedVersion == null) return false;
  return (await publishedMediaOf(deps, planId, plan.publishedVersion)).some(
    (m) => m.id === mediaId,
  );
}

/** ¿Es revisora? La misma comprobación que la revisión de planes (`planes.reviewers`). */
export function isReviewer(
  deps: { plans: Pick<PlanRepository, "isReviewer"> },
  profileId: string,
): Promise<boolean> {
  return deps.plans.isReviewer(profileId);
}
