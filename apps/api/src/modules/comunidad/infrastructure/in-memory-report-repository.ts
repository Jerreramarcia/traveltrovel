import type {
  OpenGroup,
  ReportDecision,
  ReportRepository,
  ReportTargetRef,
} from "../application/report-repository.js";
import {
  targetKeyOf,
  type GroupCursor,
  type Report,
  type ReportTargetType,
  type StopNotice,
} from "../domain/report.js";

const sameTarget = (r: Report, t: ReportTargetRef) =>
  r.targetType === t.targetType && r.targetId === t.targetId;

/** Orden de la bandeja: más denuncias primero, luego la más antigua, luego `<tipo>:<id>`. */
function compareGroups(
  a: { count: number; firstAt: Date; key: string },
  b: { count: number; firstAt: Date; key: string },
): number {
  return (
    b.count - a.count ||
    a.firstAt.getTime() - b.firstAt.getTime() ||
    (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)
  );
}

export class InMemoryReportRepository implements ReportRepository {
  private reports: Report[] = [];
  private notices: StopNotice[] = [];

  insert(report: Report): Promise<boolean> {
    const taken = this.reports.some(
      (r) => r.reporterProfileId === report.reporterProfileId && sameTarget(r, report),
    );
    if (taken) return Promise.resolve(false);
    this.reports.push(structuredClone(report));
    return Promise.resolve(true);
  }

  findByReporter(
    reporterProfileId: string,
    targetType: ReportTargetType,
    targetId: string,
  ): Promise<Report | null> {
    const found = this.reports.find(
      (r) => r.reporterProfileId === reporterProfileId && sameTarget(r, { targetType, targetId }),
    );
    return Promise.resolve(found ? structuredClone(found) : null);
  }

  countSince(reporterProfileId: string, since: Date): Promise<number> {
    return Promise.resolve(
      this.reports.filter((r) => r.reporterProfileId === reporterProfileId && r.createdAt >= since)
        .length,
    );
  }

  listOpenGroups(query: { limit: number; after: GroupCursor | null }): Promise<OpenGroup[]> {
    const groups = new Map<string, OpenGroup & { key: string }>();
    for (const r of this.reports) {
      if (r.status !== "open") continue;
      const key = targetKeyOf(r.targetType, r.targetId);
      const group = groups.get(key);
      if (!group) {
        groups.set(key, {
          key,
          targetType: r.targetType,
          targetId: r.targetId,
          planId: r.planId,
          count: 1,
          firstAt: r.createdAt,
        });
        continue;
      }
      group.count += 1;
      if (r.createdAt < group.firstAt) group.firstAt = r.createdAt;
      // Como `min(plan_id)` en Postgres: todas las de una cosa llevan el mismo plan.
      if (r.planId !== null && (group.planId === null || r.planId < group.planId)) {
        group.planId = r.planId;
      }
    }
    const after = query.after;
    const sorted = [...groups.values()]
      .sort(compareGroups)
      .filter(
        (g) =>
          after === null ||
          compareGroups(g, { count: after.count, firstAt: after.firstAt, key: after.targetKey }) >
            0,
      )
      .slice(0, query.limit);
    return Promise.resolve(
      sorted.map((g) => ({
        targetType: g.targetType,
        targetId: g.targetId,
        planId: g.planId,
        count: g.count,
        firstAt: new Date(g.firstAt),
      })),
    );
  }

  listOpenFor(targets: ReportTargetRef[]): Promise<Report[]> {
    return Promise.resolve(
      this.reports
        .map((r, order) => ({ r, order }))
        .filter(({ r }) => r.status === "open" && targets.some((t) => sameTarget(r, t)))
        .sort((a, b) => a.r.createdAt.getTime() - b.r.createdAt.getTime() || a.order - b.order)
        .map(({ r }) => structuredClone(r)),
    );
  }

  close(target: ReportTargetRef, decision: ReportDecision): Promise<string[]> {
    const reporters: string[] = [];
    this.reports = this.reports.map((r) => {
      if (r.status !== "open" || !sameTarget(r, target)) return r;
      reporters.push(r.reporterProfileId);
      return { ...r, ...decision };
    });
    return Promise.resolve(reporters);
  }

  insertStopNotice(notice: StopNotice): Promise<void> {
    this.notices.push(structuredClone(notice));
    return Promise.resolve();
  }

  countStopNoticesSince(profileId: string, since: Date): Promise<number> {
    return Promise.resolve(
      this.notices.filter((n) => n.profileId === profileId && n.createdAt >= since).length,
    );
  }
}
