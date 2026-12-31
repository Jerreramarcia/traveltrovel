import type { Draft } from "../domain/draft.js";
import {
  compactPlan,
  lineageOf,
  type Plan,
  type PlanSummaryRow,
  type PlanVersion,
} from "../domain/plan.js";
import type { PlanReview } from "../domain/review.js";
import type { PlanRepository, UseClaim, UseResponse } from "../application/plan-repository.js";

/**
 * Como Postgres: cada parada guarda su linaje (el suyo propio si es la primera) y una versión que no
 * pide la insignia no lleva la clave.
 */
const withLineage = (v: PlanVersion): PlanVersion => {
  const { badgeRequested, ...rest } = structuredClone(v);
  const copy: PlanVersion = badgeRequested === true ? { ...rest, badgeRequested } : rest;
  for (const d of copy.itinerary) for (const s of d.stops) s.originStopId = lineageOf(s);
  return copy;
};

/** Como Postgres: un borrador que no pide la insignia no lleva la clave. */
const draftCopy = (d: Draft): Draft => {
  const { badgeRequested, ...rest } = structuredClone(d);
  return badgeRequested === true ? { ...rest, badgeRequested } : rest;
};

export class InMemoryPlanRepository implements PlanRepository {
  private plans = new Map<string, Plan>();
  private versions = new Map<string, PlanVersion>();
  private drafts = new Map<string, Draft>();
  private reviews: PlanReview[] = [];
  private uses = new Set<string>();
  private reviewers = new Set<string>();
  private useRequests = new Map<string, { createdAt: Date; response: UseResponse | null }>();
  private blocked = new Set<string>();
  /** Cuándo se calculó la nota copiada de cada plan (`rating_updated_at`). */
  private ratingAt = new Map<string, number>();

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
    this.plans.set(plan.id, compactPlan(plan));
    for (const v of versions) {
      this.versions.set(InMemoryPlanRepository.key(plan.id, v.version), withLineage(v));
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
    const current = this.plans.get(plan.id);
    if (!current) return Promise.resolve(false);
    // Como Postgres: la nota no la escribe `update`, se queda la que hay.
    this.plans.set(
      plan.id,
      compactPlan({
        ...plan,
        ratingAvg: current.ratingAvg ?? null,
        ratingCount: current.ratingCount ?? 0,
      }),
    );
    return Promise.resolve(true);
  }

  setRating(planId: string, average: number | null, count: number, at: Date): Promise<boolean> {
    const current = this.plans.get(planId);
    if (!current) return Promise.resolve(false);
    const last = this.ratingAt.get(planId);
    if (last !== undefined && last > at.getTime()) return Promise.resolve(false);
    this.ratingAt.set(planId, at.getTime());
    // Como `numeric(3,2)`: dos decimales.
    const rounded = average === null ? null : Math.round(average * 100) / 100;
    this.plans.set(planId, compactPlan({ ...current, ratingAvg: rounded, ratingCount: count }));
    return Promise.resolve(true);
  }

  blockMedia(planId: string, sourceMediaIds: string[]): Promise<void> {
    for (const id of sourceMediaIds) this.blocked.add(`${planId}#${id}`);
    return Promise.resolve();
  }

  listBlockedMedia(planId: string): Promise<string[]> {
    return Promise.resolve(
      [...this.blocked]
        .filter((k) => k.startsWith(`${planId}#`))
        .map((k) => k.slice(planId.length + 1)),
    );
  }

  findBySlug(slug: string): Promise<Plan | null> {
    const found = [...this.plans.values()].find((p) => p.slug === slug);
    return Promise.resolve(found ? { ...found } : null);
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
    this.plans.set(plan.id, compactPlan(plan));
    this.drafts.set(InMemoryPlanRepository.key(draft.planId, draft.version), draftCopy(draft));
    return Promise.resolve();
  }

  getDraft(planId: string, version: number): Promise<Draft | null> {
    const found = this.drafts.get(InMemoryPlanRepository.key(planId, version));
    return Promise.resolve(found ? structuredClone(found) : null);
  }

  saveDraft(draft: Draft): Promise<void> {
    this.drafts.set(InMemoryPlanRepository.key(draft.planId, draft.version), draftCopy(draft));
    return Promise.resolve();
  }

  putVersion(version: PlanVersion): Promise<void> {
    this.versions.set(
      InMemoryPlanRepository.key(version.planId, version.version),
      withLineage(version),
    );
    return Promise.resolve();
  }

  listByAuthor(profileId: string): Promise<Plan[]> {
    return Promise.resolve(
      [...this.plans.values()]
        .filter((p) => p.authorKind === "profile" && p.authorProfileId === profileId)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .map((p) => ({ ...p })),
    );
  }

  listInReview(): Promise<{ planId: string; version: number }[]> {
    return Promise.resolve(
      [...this.versions.values()]
        .filter((v) => v.state === "in_review")
        .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
        .map((v) => ({ planId: v.planId, version: v.version })),
    );
  }

  addReview(review: PlanReview): Promise<void> {
    this.reviews.push(structuredClone(review));
    return Promise.resolve();
  }

  latestReview(planId: string, version: number): Promise<PlanReview | null> {
    const found = this.reviews
      .filter((r) => r.planId === planId && r.version === version)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
    return Promise.resolve(found ? structuredClone(found) : null);
  }

  listPlansUsedInTrip(tripId: string): Promise<string[]> {
    return Promise.resolve(
      [...this.uses].filter((k) => k.endsWith(`#${tripId}`)).map((k) => k.slice(0, k.indexOf("#"))),
    );
  }

  deleteTripUses(tripId: string): Promise<void> {
    this.uses = new Set([...this.uses].filter((k) => !k.endsWith(`#${tripId}`)));
    return Promise.resolve();
  }

  claimUseRequest(
    profileId: string,
    key: string,
    now: Date,
    expiredBefore: Date,
    abandonedBefore: Date,
  ): Promise<UseClaim> {
    let purged = 0;
    for (const [id, request] of this.useRequests) {
      if (purged === 100) break;
      if (request.createdAt < expiredBefore) {
        this.useRequests.delete(id);
        purged += 1;
      }
    }
    const id = `${profileId}#${key}`;
    const found = this.useRequests.get(id);
    const abandoned = found?.response === null && found.createdAt < abandonedBefore;
    if (!found || found.createdAt < expiredBefore || abandoned) {
      this.useRequests.set(id, { createdAt: now, response: null });
      return Promise.resolve({ state: "claimed" });
    }
    return Promise.resolve(
      found.response ? { state: "done", response: found.response } : { state: "pending" },
    );
  }

  saveUseResponse(profileId: string, key: string, response: UseResponse): Promise<void> {
    const found = this.useRequests.get(`${profileId}#${key}`);
    if (found) found.response = response;
    return Promise.resolve();
  }

  releaseUseRequest(profileId: string, key: string): Promise<void> {
    this.useRequests.delete(`${profileId}#${key}`);
    return Promise.resolve();
  }

  deleteUseRequests(profileId: string): Promise<void> {
    for (const id of this.useRequests.keys()) {
      if (id.startsWith(`${profileId}#`)) this.useRequests.delete(id);
    }
    return Promise.resolve();
  }

  recordUse(planId: string, tripId: string): Promise<boolean> {
    const key = `${planId}#${tripId}`;
    const plan = this.plans.get(planId);
    if (!plan || this.uses.has(key)) return Promise.resolve(false);
    this.uses.add(key);
    this.plans.set(planId, { ...plan, uses: plan.uses + 1 });
    return Promise.resolve(true);
  }

  addReviewer(profileId: string): Promise<void> {
    this.reviewers.add(profileId);
    return Promise.resolve();
  }

  isReviewer(profileId: string): Promise<boolean> {
    return Promise.resolve(this.reviewers.has(profileId));
  }

  deleteReviewer(profileId: string): Promise<void> {
    this.reviewers.delete(profileId);
    return Promise.resolve();
  }

  deletePlan(planId: string): Promise<void> {
    this.plans.delete(planId);
    this.reviews = this.reviews.filter((r) => r.planId !== planId);
    this.uses = new Set([...this.uses].filter((k) => !k.startsWith(`${planId}#`)));
    this.blocked = new Set([...this.blocked].filter((k) => !k.startsWith(`${planId}#`)));
    this.ratingAt.delete(planId);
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
      reviews: structuredClone(this.reviews),
      uses: new Set(this.uses),
      reviewers: new Set(this.reviewers),
      useRequests: structuredClone(this.useRequests),
      blocked: new Set(this.blocked),
      ratingAt: new Map(this.ratingAt),
    };
    try {
      return await fn(this);
    } catch (error) {
      this.plans = before.plans;
      this.versions = before.versions;
      this.drafts = before.drafts;
      this.reviews = before.reviews;
      this.uses = before.uses;
      this.reviewers = before.reviewers;
      this.useRequests = before.useRequests;
      this.blocked = before.blocked;
      this.ratingAt = before.ratingAt;
      throw error;
    }
  }
}
