import { isPublic } from "../domain/plan.js";
import type { PlanRepository } from "./plan-repository.js";
import type { SearchIndex } from "./search-index.js";

/**
 * Deja el índice de búsqueda como el plan: con su versión publicada si se ve en la lectura
 * pública, y sin él si no. Se llama al aprobar, ocultar, mostrar, destacar, sumar un uso, retirar,
 * quitar la insignia o una foto, y al cambiar la nota.
 */
export async function reindexPlan(
  deps: { plans: PlanRepository; search: SearchIndex },
  planId: string,
): Promise<void> {
  const plan = await deps.plans.findById(planId);
  if (!plan || !isPublic(plan) || plan.publishedVersion === null) {
    await deps.search.remove(planId);
    return;
  }
  const version = await deps.plans.getVersion(planId, plan.publishedVersion);
  if (!version) {
    await deps.search.remove(planId);
    return;
  }
  await deps.search.upsert(planId, {
    title: version.title,
    city: version.city,
    country: version.country,
    summary: version.summary,
    stopNames: version.itinerary.flatMap((d) => d.stops.map((s) => s.name)),
    categories: version.categories,
    days: version.itinerary.length,
    featured: plan.featured,
    uses: plan.uses,
    publishedAt: version.publishedAt ?? version.createdAt,
    verified: plan.verified === true,
    ratingAvg: plan.ratingAvg ?? null,
    ratingCount: plan.ratingCount ?? 0,
    authorProfileId: plan.authorProfileId,
  });
}
