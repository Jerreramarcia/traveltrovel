import { and, asc, count, eq, gte, or, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type {
  OpenGroup,
  ReportDecision,
  ReportRepository,
  ReportTargetRef,
} from "../application/report-repository.js";
import type {
  GroupCursor,
  ModerationAction,
  Report,
  ReportStatus,
  ReportTargetType,
  StopNotice,
} from "../domain/report.js";
import { reports, stopNotices } from "./schema.js";

// Tipo, estado y acción son `text`: los valores válidos los garantiza la aplicación.
const toReport = (row: typeof reports.$inferSelect): Report => ({
  ...row,
  targetType: row.targetType as ReportTargetType,
  status: row.status as ReportStatus,
  action: row.action as ModerationAction | null,
});

const matches = (t: ReportTargetRef) =>
  and(eq(reports.targetType, t.targetType), eq(reports.targetId, t.targetId));

// El orden de la bandeja; la clave en orden de bytes (`C`), como la compara la memoria.
const groupCount = sql<number>`count(*)::int`;
const groupFirstAt = sql<Date>`min(${reports.createdAt})`.mapWith(reports.createdAt);
const groupKey = sql`(${reports.targetType} || ':' || ${reports.targetId}::text) collate "C"`;

export class DrizzleReportRepository implements ReportRepository {
  constructor(private readonly db: PostgresJsDatabase) {}

  async insert(report: Report): Promise<boolean> {
    const inserted = await this.db
      .insert(reports)
      .values(report)
      .onConflictDoNothing({
        target: [reports.reporterProfileId, reports.targetType, reports.targetId],
      })
      .returning({ id: reports.id });
    return inserted.length > 0;
  }

  async findByReporter(
    reporterProfileId: string,
    targetType: ReportTargetType,
    targetId: string,
  ): Promise<Report | null> {
    const [row] = await this.db
      .select()
      .from(reports)
      .where(
        and(eq(reports.reporterProfileId, reporterProfileId), matches({ targetType, targetId })),
      );
    return row ? toReport(row) : null;
  }

  async countSince(reporterProfileId: string, since: Date): Promise<number> {
    const [row] = await this.db
      .select({ n: count() })
      .from(reports)
      .where(and(eq(reports.reporterProfileId, reporterProfileId), gte(reports.createdAt, since)));
    return row?.n ?? 0;
  }

  async listOpenGroups(query: { limit: number; after: GroupCursor | null }): Promise<OpenGroup[]> {
    const after = query.after;
    const having = after
      ? sql`count(*) < ${after.count} or (count(*) = ${after.count} and (min(${reports.createdAt}) > ${after.firstAt.toISOString()}::timestamptz or (min(${reports.createdAt}) = ${after.firstAt.toISOString()}::timestamptz and ${groupKey} > ${after.targetKey})))`
      : undefined;
    const rows = await this.db
      .select({
        targetType: reports.targetType,
        targetId: reports.targetId,
        // Todas las de una cosa llevan el mismo plan; `min` sobre texto porque uuid no tiene.
        planId: sql<string | null>`min(${reports.planId}::text)`,
        count: groupCount,
        firstAt: groupFirstAt,
      })
      .from(reports)
      .where(eq(reports.status, "open"))
      .groupBy(reports.targetType, reports.targetId)
      .having(having)
      .orderBy(sql`count(*) desc`, sql`min(${reports.createdAt}) asc`, sql`${groupKey} asc`)
      .limit(query.limit);
    return rows.map((r) => ({ ...r, targetType: r.targetType as ReportTargetType }));
  }

  async listOpenFor(targets: ReportTargetRef[]): Promise<Report[]> {
    if (targets.length === 0) return [];
    const rows = await this.db
      .select()
      .from(reports)
      .where(and(eq(reports.status, "open"), or(...targets.map(matches))))
      .orderBy(asc(reports.createdAt), asc(reports.id));
    return rows.map(toReport);
  }

  async close(target: ReportTargetRef, decision: ReportDecision): Promise<string[]> {
    // Con dos revisoras a la vez, la segunda espera a la primera y ya no ve filas abiertas.
    const closed = await this.db
      .update(reports)
      .set(decision)
      .where(and(eq(reports.status, "open"), matches(target)))
      .returning({ reporter: reports.reporterProfileId });
    return closed.map((c) => c.reporter);
  }

  async insertStopNotice(notice: StopNotice): Promise<void> {
    await this.db.insert(stopNotices).values(notice);
  }

  async countStopNoticesSince(profileId: string, since: Date): Promise<number> {
    const [row] = await this.db
      .select({ n: count() })
      .from(stopNotices)
      .where(and(eq(stopNotices.profileId, profileId), gte(stopNotices.createdAt, since)));
    return row?.n ?? 0;
  }
}
