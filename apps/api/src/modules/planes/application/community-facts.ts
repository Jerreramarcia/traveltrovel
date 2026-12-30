import { isPublic } from "../domain/plan.js";
import type { PlanRepository } from "./plan-repository.js";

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
