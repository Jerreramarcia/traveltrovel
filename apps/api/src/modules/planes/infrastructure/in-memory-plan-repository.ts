import type { Draft } from "../domain/draft.js";
import type { Plan, PlanSummaryRow, PlanVersion } from "../domain/plan.js";
import type { PlanRepository } from "../application/plan-repository.js";

export class InMemoryPlanRepository implements PlanRepository {
  private plans = new Map<string, Plan>();
  private versions = new Map<string, PlanVersion>();
  private drafts = new Map<string, Draft>();

  private static key(planId: string, version: number): string {
    return `${planId}#${String(version)}`;
  }

  /** Las mismas reglas de unicidad que la base: id, slug y un plan de `profile` por viaje. */
  private checkInsertable(plan: Plan): Error | null {
    if (this.plans.has(plan.id)) return new Error("el plan ya existe");
    if (plan.slug !== null && [...this.plans.values()].some((p) => p.slug === plan.slug)) {
      return new Error("el slug ya existe");
    }
    if (
      plan.authorKind === "profile" &&
      plan.sourceTripId !== null &&
      [...this.plans.values()].some(
        (p) => p.authorKind === "profile" && p.sourceTripId === plan.sourceTripId,
      )
    ) {
      return new Error("el viaje ya tiene un plan");
    }
    return null;
  }

  insert(plan: Plan, versions: PlanVersion[]): Promise<void> {
    const problem = this.checkInsertable(plan);
    if (problem) return Promise.reject(problem);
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

  findByIdForUpdate(id: string): Promise<Plan | null> {
    return this.findById(id);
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

  findBySourceTrip(tripId: string): Promise<Plan | null> {
    const found = [...this.plans.values()].find(
      (p) => p.authorKind === "profile" && p.sourceTripId === tripId,
    );
    return Promise.resolve(found ? { ...found } : null);
  }

  insertDraftPlan(plan: Plan, draft: Draft): Promise<void> {
    const problem = this.checkInsertable(plan);
    if (problem) return Promise.reject(problem);
    this.plans.set(plan.id, { ...plan });
    this.drafts.set(
      InMemoryPlanRepository.key(draft.planId, draft.version),
      structuredClone(draft),
    );
    return Promise.resolve();
  }

  getDraft(planId: string, version: number): Promise<Draft | null> {
    const found = this.drafts.get(InMemoryPlanRepository.key(planId, version));
    return Promise.resolve(found ? structuredClone(found) : null);
  }

  saveDraft(draft: Draft): Promise<void> {
    this.drafts.set(
      InMemoryPlanRepository.key(draft.planId, draft.version),
      structuredClone(draft),
    );
    return Promise.resolve();
  }

  putVersion(version: PlanVersion): Promise<void> {
    this.versions.set(
      InMemoryPlanRepository.key(version.planId, version.version),
      structuredClone(version),
    );
    return Promise.resolve();
  }

  deletePlan(planId: string): Promise<void> {
    this.plans.delete(planId);
    for (const map of [this.versions, this.drafts]) {
      for (const key of [...map.keys()]) if (key.startsWith(`${planId}#`)) map.delete(key);
    }
    return Promise.resolve();
  }

  /** Todo o nada: si `fn` lanza, el estado vuelve a lo que había. Sin concurrencia real, basta la copia. */
  async withTransaction<T>(fn: (repo: PlanRepository) => Promise<T>): Promise<T> {
    const before = {
      plans: structuredClone(this.plans),
      versions: structuredClone(this.versions),
      drafts: structuredClone(this.drafts),
    };
    try {
      return await fn(this);
    } catch (error) {
      this.plans = before.plans;
      this.versions = before.versions;
      this.drafts = before.drafts;
      throw error;
    }
  }
}
