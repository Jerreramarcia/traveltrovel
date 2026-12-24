import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type { PlanRepository } from "../application/plan-repository.js";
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
import { planDays, planStops, planVersions, plans } from "./schema.js";

type PlanRow = typeof plans.$inferSelect;
type VersionRow = typeof planVersions.$inferSelect;
type StopRow = typeof planStops.$inferSelect;

const toPlan = (row: PlanRow): Plan => ({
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
  travelToNext: row.travelToNext as TravelToNext | null,
  sources: row.sources,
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
});

export class DrizzlePlanRepository implements PlanRepository {
  constructor(private readonly db: PostgresJsDatabase) {}

  async insert(plan: Plan, versions: PlanVersion[]): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.insert(plans).values({ ...plan });
      for (const v of versions) {
        const { itinerary, ...rest } = v;
        await tx.insert(planVersions).values({ ...rest });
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
            planId: v.planId,
            version: v.version,
            day: d.day,
            position,
          })),
        );
        if (stops.length > 0) await tx.insert(planStops).values(stops);
      }
    });
  }

  async findById(id: string): Promise<Plan | null> {
    const [row] = await this.db.select().from(plans).where(eq(plans.id, id));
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
      })
      .where(eq(plans.id, plan.id))
      .returning({ id: plans.id });
    return rows.length > 0;
  }
}
