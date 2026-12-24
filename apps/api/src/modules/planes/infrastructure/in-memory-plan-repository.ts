import type { Plan, PlanSummaryRow, PlanVersion } from "../domain/plan.js";
import type { PlanRepository } from "../application/plan-repository.js";

export class InMemoryPlanRepository implements PlanRepository {
  private readonly plans = new Map<string, Plan>();
  private readonly versions = new Map<string, PlanVersion>();

  private static key(planId: string, version: number): string {
    return `${planId}#${String(version)}`;
  }

  insert(plan: Plan, versions: PlanVersion[]): Promise<void> {
    if (this.plans.has(plan.id)) return Promise.reject(new Error("el plan ya existe"));
    if (plan.slug !== null && [...this.plans.values()].some((p) => p.slug === plan.slug)) {
      return Promise.reject(new Error("el slug ya existe"));
    }
    if (
      plan.authorKind === "profile" &&
      plan.sourceTripId !== null &&
      [...this.plans.values()].some(
        (p) => p.authorKind === "profile" && p.sourceTripId === plan.sourceTripId,
      )
    ) {
      return Promise.reject(new Error("el viaje ya tiene un plan"));
    }
    this.plans.set(plan.id, { ...plan });
    for (const v of versions) {
      this.versions.set(InMemoryPlanRepository.key(plan.id, v.version), structuredClone(v));
    }
    return Promise.resolve();
  }

  findById(id: string): Promise<Plan | null> {
    const plan = this.plans.get(id);
    return Promise.resolve(plan ? { ...plan } : null);
  }

  getVersion(planId: string, version: number): Promise<PlanVersion | null> {
    const found = this.versions.get(InMemoryPlanRepository.key(planId, version));
    return Promise.resolve(found ? structuredClone(found) : null);
  }

  listSummaries(ids: string[]): Promise<PlanSummaryRow[]> {
    const rows: PlanSummaryRow[] = [];
    for (const id of ids) {
      const plan = this.plans.get(id);
      if (!plan || plan.publishedVersion === null) continue;
      const v = this.versions.get(InMemoryPlanRepository.key(id, plan.publishedVersion));
      if (!v) continue;
      rows.push({
        plan: { ...plan },
        version: {
          version: v.version,
          title: v.title,
          city: v.city,
          country: v.country,
          categories: [...v.categories],
          days: v.itinerary.length,
          stops: v.itinerary.reduce((sum, d) => sum + d.stops.length, 0),
        },
      });
    }
    return Promise.resolve(rows);
  }

  update(plan: Plan): Promise<boolean> {
    if (!this.plans.has(plan.id)) return Promise.resolve(false);
    this.plans.set(plan.id, { ...plan });
    return Promise.resolve(true);
  }
}
