import { and, asc, desc, eq, inArray, isNull, lt, lte, or, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type { PlanRepository, UseClaim, UseResponse } from "../application/plan-repository.js";
import type { PlanReview, ReviewDecision, ReviewReason } from "../domain/review.js";
import type { Draft, DraftDay, DraftDetails, DraftSelection } from "../domain/draft.js";
import type {
  AuthorKind,
  Excursion,
  Plan,
  PlanDay,
  PlanStatus,
  PlanStop,
  PlanSummaryRow,
  PlanVersion,
  PlanVersionState,
  TravelToNext,
} from "../domain/plan.js";
import { compactPlan, lineageOf } from "../domain/plan.js";
import {
  blockedMedia,
  planDays,
  planDrafts,
  planReviews,
  planSearch,
  planStops,
  planUses,
  planVersions,
  plans,
  reviewers,
  useRequests,
} from "./schema.js";

type Db = PostgresJsDatabase | Parameters<Parameters<PostgresJsDatabase["transaction"]>[0]>[0];

type PlanRow = typeof plans.$inferSelect;
type VersionRow = typeof planVersions.$inferSelect;
type StopRow = typeof planStops.$inferSelect;

// Sin las claves que no tienen valor (`compactPlan`): un plan visible, sin insignia, sin nota y sin
// retirar es igual que antes de guardarlo.
const toPlan = (row: PlanRow): Plan =>
  compactPlan({
    id: row.id,
    authorKind: row.authorKind as AuthorKind,
    authorProfileId: row.authorProfileId,
    slug: row.slug,
    status: row.status as PlanStatus,
    publishedVersion: row.publishedVersion,
    currentVersion: row.currentVersion,
    featured: row.featured,
    uses: row.uses,
    sourceTripId: row.sourceTripId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    hiddenAt: row.hiddenAt,
    verified: row.verified,
    verifiedBy: row.verifiedBy,
    verifiedAt: row.verifiedAt,
    ratingAvg: row.ratingAvg,
    ratingCount: row.ratingCount,
    removedAt: row.removedAt,
    removedReason: row.removedReason,
  });

/** Las columnas de `plans` que se escriben al insertar (la nota empieza vacía: `setRating`). */
const planRow = (plan: Plan) => ({
  id: plan.id,
  authorKind: plan.authorKind,
  authorProfileId: plan.authorProfileId,
  slug: plan.slug,
  status: plan.status,
  publishedVersion: plan.publishedVersion,
  currentVersion: plan.currentVersion,
  featured: plan.featured,
  uses: plan.uses,
  sourceTripId: plan.sourceTripId,
  createdAt: plan.createdAt,
  updatedAt: plan.updatedAt,
  hiddenAt: plan.hiddenAt ?? null,
  verified: plan.verified ?? false,
  verifiedBy: plan.verifiedBy ?? null,
  verifiedAt: plan.verifiedAt ?? null,
  removedAt: plan.removedAt ?? null,
  removedReason: plan.removedReason ?? null,
});

const toStop = (row: StopRow): PlanStop => ({
  id: row.id,
  time: row.time,
  durationMinutes: row.durationMinutes,
  name: row.name,
  kind: row.kind,
  neighborhood: row.neighborhood,
  lat: row.lat,
  lng: row.lng,
  priceLevel: row.priceLevel,
  isHiddenGem: row.isHiddenGem,
  whatToDo: row.whatToDo,
  tip: row.tip,
  travelToNext:
    row.travelToNext === null
      ? null
      : { ...(row.travelToNext as Omit<TravelToNext, "note">), note: row.travelNote },
  sources: row.sources,
  originStopId: row.originStopId ?? row.id,
});

const toVersion = (row: VersionRow, itinerary: PlanDay[]): PlanVersion => ({
  planId: row.planId,
  version: row.version,
  state: row.state as PlanVersionState,
  title: row.title,
  city: row.city,
  country: row.country,
  timeZone: row.timeZone,
  summary: row.summary,
  forWhom: row.forWhom,
  categories: row.categories,
  pace: row.pace,
  bestTime: row.bestTime,
  budgetPerDayEur: row.budgetPerDayEur,
  tips: row.tips,
  checkedOn: row.checkedOn,
  itinerary,
  createdAt: row.createdAt,
  publishedAt: row.publishedAt,
  // Sin la clave si no la pidió: una versión de antes de la 6b es igual que al guardarla.
  ...(row.badgeRequested ? { badgeRequested: true } : {}),
});

type DraftRow = typeof planDrafts.$inferSelect;

const draftRow = (d: Draft) => ({
  planId: d.planId,
  version: d.version,
  step: d.step,
  peopleConfirmed: d.peopleConfirmed,
  summaryTouched: d.summaryTouched,
  categoriesTouched: d.categoriesTouched,
  details: d.details,
  itinerary: d.itinerary,
  selection: d.selection,
  city: d.city,
  country: d.country,
  timeZone: d.timeZone,
  updatedAt: d.updatedAt,
  badgeRequested: d.badgeRequested ?? false,
});

/** Los borradores guardados antes de la fase 6c no llevan `note` en sus tramos. */
const draftDays = (days: DraftDay[]): DraftDay[] =>
  days.map((day) => ({
    ...day,
    stops: day.stops.map((s) => ({
      ...s,
      travelToNext: s.travelToNext && { ...s.travelToNext, note: s.travelToNext.note ?? null },
    })),
  }));

const toDraft = (row: DraftRow): Draft => ({
  planId: row.planId,
  version: row.version,
  step: row.step,
  peopleConfirmed: row.peopleConfirmed,
  summaryTouched: row.summaryTouched,
  categoriesTouched: row.categoriesTouched,
  details: row.details as DraftDetails,
  itinerary: draftDays(row.itinerary as DraftDay[]),
  selection: row.selection as DraftSelection[],
  city: row.city,
  country: row.country,
  timeZone: row.timeZone,
  updatedAt: row.updatedAt,
  ...(row.badgeRequested ? { badgeRequested: true } : {}),
});

export class DrizzlePlanRepository implements PlanRepository {
  constructor(private readonly db: Db) {}

  /** Las filas de una versión: la versión, sus días y sus paradas. */
  private async insertVersion(tx: Db, v: PlanVersion): Promise<void> {
    const { itinerary, ...rest } = v;
    await tx.insert(planVersions).values({ ...rest, badgeRequested: v.badgeRequested ?? false });
    if (itinerary.length > 0) {
      await tx.insert(planDays).values(
        itinerary.map((d) => ({
          planId: v.planId,
          version: v.version,
          day: d.day,
          title: d.title,
          excursion: d.excursion,
        })),
      );
    }
    const stops = itinerary.flatMap((d) =>
      d.stops.map((s, position) => ({
        ...s,
        // La nota va en su columna; el JSON guarda solo el modo y los minutos.
        travelToNext: s.travelToNext && {
          mode: s.travelToNext.mode,
          minutes: s.travelToNext.minutes,
        },
        travelNote: s.travelToNext?.note ?? null,
        originStopId: lineageOf(s),
        planId: v.planId,
        version: v.version,
        day: d.day,
        position,
      })),
    );
    if (stops.length > 0) await tx.insert(planStops).values(stops);
  }

  async insert(plan: Plan, versions: PlanVersion[]): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.insert(plans).values(planRow(plan));
      for (const v of versions) await this.insertVersion(tx, v);
    });
  }

  async findBySlug(slug: string): Promise<Plan | null> {
    const [row] = await this.db.select().from(plans).where(eq(plans.slug, slug));
    return row ? toPlan(row) : null;
  }

  async findBySourceTrip(tripId: string): Promise<Plan | null> {
    const [row] = await this.db
      .select()
      .from(plans)
      .where(and(eq(plans.sourceTripId, tripId), eq(plans.authorKind, "profile")));
    return row ? toPlan(row) : null;
  }

  async insertDraftPlan(plan: Plan, draft: Draft): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.insert(plans).values(planRow(plan));
      await tx.insert(planDrafts).values(draftRow(draft));
    });
  }

  async getDraft(planId: string, version: number): Promise<Draft | null> {
    const [row] = await this.db
      .select()
      .from(planDrafts)
      .where(and(eq(planDrafts.planId, planId), eq(planDrafts.version, version)));
    return row ? toDraft(row) : null;
  }

  async saveDraft(draft: Draft): Promise<void> {
    const values = draftRow(draft);
    await this.db
      .insert(planDrafts)
      .values(values)
      .onConflictDoUpdate({ target: [planDrafts.planId, planDrafts.version], set: values });
  }

  async putVersion(version: PlanVersion): Promise<void> {
    await this.db.transaction(async (tx) => {
      const where = (t: typeof planDays | typeof planStops | typeof planVersions) =>
        and(eq(t.planId, version.planId), eq(t.version, version.version));
      await tx.delete(planStops).where(where(planStops));
      await tx.delete(planDays).where(where(planDays));
      await tx.delete(planVersions).where(where(planVersions));
      await this.insertVersion(tx, version);
    });
  }

  async deletePlan(planId: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      for (const table of [
        planStops,
        planDays,
        planVersions,
        planDrafts,
        planReviews,
        planUses,
        planSearch,
        blockedMedia,
      ]) {
        await tx.delete(table).where(eq(table.planId, planId));
      }
      await tx.delete(plans).where(eq(plans.id, planId));
    });
  }

  async listByAuthor(profileId: string): Promise<Plan[]> {
    const rows = await this.db
      .select()
      .from(plans)
      .where(and(eq(plans.authorKind, "profile"), eq(plans.authorProfileId, profileId)))
      .orderBy(desc(plans.createdAt), desc(plans.id));
    return rows.map(toPlan);
  }

  async listInReview(): Promise<{ planId: string; version: number }[]> {
    return this.db
      .select({ planId: planVersions.planId, version: planVersions.version })
      .from(planVersions)
      .where(eq(planVersions.state, "in_review"))
      .orderBy(asc(planVersions.createdAt), asc(planVersions.planId));
  }

  async addReview(review: PlanReview): Promise<void> {
    await this.db.insert(planReviews).values({
      ...review,
      badgeDecision: review.badgeDecision ?? null,
      badgeReason: review.badgeReason ?? null,
    });
  }

  async latestReview(planId: string, version: number): Promise<PlanReview | null> {
    const [row] = await this.db
      .select()
      .from(planReviews)
      .where(and(eq(planReviews.planId, planId), eq(planReviews.version, version)))
      .orderBy(desc(planReviews.createdAt), desc(planReviews.id))
      .limit(1);
    if (!row) return null;
    return {
      id: row.id,
      planId: row.planId,
      version: row.version,
      decision: row.decision as ReviewDecision,
      reasons: row.reasons as ReviewReason[],
      note: row.note,
      reviewerProfileId: row.reviewerProfileId,
      createdAt: row.createdAt,
      ...(row.badgeDecision === null
        ? {}
        : { badgeDecision: row.badgeDecision as "granted" | "denied" }),
      ...(row.badgeReason === null ? {} : { badgeReason: row.badgeReason }),
    };
  }

  async recordUse(planId: string, tripId: string): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const inserted = await tx
        .insert(planUses)
        .values({ planId, tripId })
        .onConflictDoNothing()
        .returning({ planId: planUses.planId });
      if (inserted.length === 0) return false;
      await tx
        .update(plans)
        .set({ uses: sql`${plans.uses} + 1` })
        .where(eq(plans.id, planId));
      return true;
    });
  }

  async listPlansUsedInTrip(tripId: string): Promise<string[]> {
    const rows = await this.db
      .select({ planId: planUses.planId })
      .from(planUses)
      .where(eq(planUses.tripId, tripId));
    return rows.map((r) => r.planId);
  }

  async deleteTripUses(tripId: string): Promise<void> {
    await this.db.delete(planUses).where(eq(planUses.tripId, tripId));
  }

  async claimUseRequest(
    profileId: string,
    key: string,
    now: Date,
    expiredBefore: Date,
    abandonedBefore: Date,
  ): Promise<UseClaim> {
    // Las caducadas de cualquiera se borran aquí, de 100 en 100: no hay cron que las barra.
    const stale = this.db
      .select({ profileId: useRequests.profileId, key: useRequests.key })
      .from(useRequests)
      .where(lt(useRequests.createdAt, expiredBefore))
      .limit(100);
    await this.db
      .delete(useRequests)
      .where(sql`(${useRequests.profileId}, ${useRequests.key}) in ${stale}`);
    // Una sola sentencia: de dos peticiones a la vez solo una inserta (o renueva la caducada o la
    // abandonada, la que sigue sin respuesta pasado el corte).
    const claimed = await this.db
      .insert(useRequests)
      .values({ profileId, key, createdAt: now })
      .onConflictDoUpdate({
        target: [useRequests.profileId, useRequests.key],
        set: { response: null, createdAt: now },
        setWhere: or(
          lt(useRequests.createdAt, expiredBefore),
          and(isNull(useRequests.response), lt(useRequests.createdAt, abandonedBefore)),
        ),
      })
      .returning({ key: useRequests.key });
    if (claimed.length > 0) return { state: "claimed" };
    const rows = await this.db
      .select({ response: useRequests.response })
      .from(useRequests)
      .where(and(eq(useRequests.profileId, profileId), eq(useRequests.key, key)));
    const response = rows[0]?.response;
    return response ? { state: "done", response } : { state: "pending" };
  }

  async saveUseResponse(profileId: string, key: string, response: UseResponse): Promise<void> {
    await this.db
      .update(useRequests)
      .set({ response })
      .where(and(eq(useRequests.profileId, profileId), eq(useRequests.key, key)));
  }

  async releaseUseRequest(profileId: string, key: string): Promise<void> {
    await this.db
      .delete(useRequests)
      .where(and(eq(useRequests.profileId, profileId), eq(useRequests.key, key)));
  }

  async deleteUseRequests(profileId: string): Promise<void> {
    await this.db.delete(useRequests).where(eq(useRequests.profileId, profileId));
  }

  async addReviewer(profileId: string): Promise<void> {
    await this.db.insert(reviewers).values({ profileId }).onConflictDoNothing();
  }

  async isReviewer(profileId: string): Promise<boolean> {
    const rows = await this.db
      .select({ id: reviewers.profileId })
      .from(reviewers)
      .where(eq(reviewers.profileId, profileId));
    return rows.length > 0;
  }

  async deleteReviewer(profileId: string): Promise<void> {
    await this.db.delete(reviewers).where(eq(reviewers.profileId, profileId));
  }

  withTransaction<T>(fn: (repo: PlanRepository) => Promise<T>): Promise<T> {
    return this.db.transaction((tx) => fn(new DrizzlePlanRepository(tx)));
  }

  async findById(id: string): Promise<Plan | null> {
    const [row] = await this.db.select().from(plans).where(eq(plans.id, id));
    return row ? toPlan(row) : null;
  }

  async findByIdForUpdate(id: string): Promise<Plan | null> {
    const [row] = await this.db.select().from(plans).where(eq(plans.id, id)).for("update");
    return row ? toPlan(row) : null;
  }

  async getVersion(planId: string, version: number): Promise<PlanVersion | null> {
    const [row] = await this.db
      .select()
      .from(planVersions)
      .where(and(eq(planVersions.planId, planId), eq(planVersions.version, version)));
    if (!row) return null;
    const days = await this.db
      .select()
      .from(planDays)
      .where(and(eq(planDays.planId, planId), eq(planDays.version, version)))
      .orderBy(asc(planDays.day));
    const stops = await this.db
      .select()
      .from(planStops)
      .where(and(eq(planStops.planId, planId), eq(planStops.version, version)))
      .orderBy(asc(planStops.day), asc(planStops.position));
    const itinerary: PlanDay[] = days.map((d) => ({
      day: d.day,
      title: d.title,
      excursion: d.excursion as Excursion | null,
      stops: stops.filter((s) => s.day === d.day).map(toStop),
    }));
    return toVersion(row, itinerary);
  }

  async listSummaries(ids: string[]): Promise<PlanSummaryRow[]> {
    if (ids.length === 0) return [];
    const rows = await this.db
      .select({
        plan: plans,
        version: planVersions,
        days: sql<number>`(select count(*)::int from ${planDays} d where d.plan_id = ${planVersions.planId} and d.version = ${planVersions.version})`,
        stops: sql<number>`(select count(*)::int from ${planStops} s where s.plan_id = ${planVersions.planId} and s.version = ${planVersions.version})`,
      })
      .from(plans)
      .innerJoin(
        planVersions,
        and(eq(planVersions.planId, plans.id), eq(planVersions.version, plans.publishedVersion)),
      )
      .where(inArray(plans.id, ids));
    const byId = new Map(rows.map((r) => [r.plan.id, r]));
    const out: PlanSummaryRow[] = [];
    for (const id of ids) {
      const r = byId.get(id);
      if (!r) continue;
      out.push({
        plan: toPlan(r.plan),
        version: {
          version: r.version.version,
          title: r.version.title,
          city: r.version.city,
          country: r.version.country,
          categories: r.version.categories,
          days: r.days,
          stops: r.stops,
        },
      });
    }
    return out;
  }

  async update(plan: Plan): Promise<boolean> {
    const rows = await this.db
      .update(plans)
      .set({
        status: plan.status,
        publishedVersion: plan.publishedVersion,
        currentVersion: plan.currentVersion,
        featured: plan.featured,
        uses: plan.uses,
        updatedAt: plan.updatedAt,
        hiddenAt: plan.hiddenAt ?? null,
        verified: plan.verified ?? false,
        verifiedBy: plan.verifiedBy ?? null,
        verifiedAt: plan.verifiedAt ?? null,
        removedAt: plan.removedAt ?? null,
        removedReason: plan.removedReason ?? null,
      })
      .where(eq(plans.id, plan.id))
      .returning({ id: plans.id });
    return rows.length > 0;
  }

  async setRating(
    planId: string,
    average: number | null,
    count: number,
    at: Date,
  ): Promise<boolean> {
    const rows = await this.db
      .update(plans)
      .set({ ratingAvg: average, ratingCount: count, ratingUpdatedAt: at })
      .where(
        and(
          eq(plans.id, planId),
          or(isNull(plans.ratingUpdatedAt), lte(plans.ratingUpdatedAt, at)),
        ),
      )
      .returning({ id: plans.id });
    return rows.length > 0;
  }

  async blockMedia(planId: string, sourceMediaIds: string[]): Promise<void> {
    if (sourceMediaIds.length === 0) return;
    await this.db
      .insert(blockedMedia)
      .values([...new Set(sourceMediaIds)].map((sourceMediaId) => ({ planId, sourceMediaId })))
      .onConflictDoNothing();
  }

  async listBlockedMedia(planId: string): Promise<string[]> {
    const rows = await this.db
      .select({ id: blockedMedia.sourceMediaId })
      .from(blockedMedia)
      .where(eq(blockedMedia.planId, planId));
    return rows.map((r) => r.id);
  }
}
