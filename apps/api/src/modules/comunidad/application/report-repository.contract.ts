import { afterEach, describe, expect, it } from "vitest";
import { targetKeyOf, type Report, type StopNotice } from "../domain/report.js";
import type { ReportRepository } from "./report-repository.js";

type Subject = { repo: ReportRepository; cleanup(): Promise<void> };

/**
 * Prefijo de los ids de la batería: la base real se comparte y solo se borra esto. Ojo: la bandeja
 * lee todas las denuncias abiertas, así que estas pruebas comparan solo las cosas con este prefijo.
 */
export const REPORT_TEST_ID_PREFIX = "00000000-0000-7000-8d07-";

let counter = 0;
const nextId = () => `${REPORT_TEST_ID_PREFIX}${String(++counter).padStart(12, "0")}`;
const at = (n: number) => new Date(Date.UTC(2027, 9, 20, 12, 0, n));

const report = (overrides: Partial<Report> = {}): Report => {
  const targetId = nextId();
  return {
    id: nextId(),
    reporterProfileId: nextId(),
    targetType: "plan",
    targetId,
    planId: targetId,
    reason: "spam",
    text: null,
    status: "open",
    decidedBy: null,
    action: null,
    decisionReason: null,
    decidedAt: null,
    createdAt: at(0),
    ...overrides,
  };
};

const ours = (key: string) => key.split(":")[1]?.startsWith(REPORT_TEST_ID_PREFIX) ?? false;

export function describeReportRepositoryContract(name: string, make: () => Promise<Subject>) {
  describe(`ReportRepository (${name})`, () => {
    let subject: Subject | undefined;
    const repo = async () => {
      subject = await make();
      return subject.repo;
    };
    afterEach(async () => {
      await subject?.cleanup();
      subject = undefined;
    });

    it("inserts and finds a report; the same person and thing twice keeps one, also at once", async () => {
      const r = await repo();
      const one = report({ text: "Copiado de una web" });
      expect(await r.insert(one)).toBe(true);
      expect(await r.findOpenByReporter(one.reporterProfileId, "plan", one.targetId)).toEqual(one);
      expect(await r.findOpenByReporter(nextId(), "plan", one.targetId)).toBeNull();
      expect(
        await r.insert(
          report({ reporterProfileId: one.reporterProfileId, targetId: one.targetId }),
        ),
      ).toBe(false);
      const reporter = nextId();
      const targetId = nextId();
      const results = await Promise.all(
        [0, 1].map(() => r.insert(report({ reporterProfileId: reporter, targetId }))),
      );
      expect(results.filter(Boolean)).toHaveLength(1);
      // El mismo id con otro tipo es otra cosa.
      expect(
        await r.insert(
          report({ reporterProfileId: reporter, targetId, targetType: "review", planId: null }),
        ),
      ).toBe(true);
    });

    it("once decided, the same person can report the same thing again (one open at a time)", async () => {
      const r = await repo();
      const one = report();
      await r.insert(one);
      const decision = {
        status: "actioned" as const,
        decidedBy: nextId(),
        action: "hide" as const,
        decisionReason: "photos",
        decidedAt: at(9),
      };
      await r.close({ targetType: "plan", targetId: one.targetId }, decision);
      expect(await r.findOpenByReporter(one.reporterProfileId, "plan", one.targetId)).toBeNull();
      const again = report({
        reporterProfileId: one.reporterProfileId,
        targetId: one.targetId,
        createdAt: at(20),
      });
      expect(await r.insert(again)).toBe(true);
      expect(await r.findOpenByReporter(one.reporterProfileId, "plan", one.targetId)).toEqual(
        again,
      );
      expect(
        await r.insert(
          report({ reporterProfileId: one.reporterProfileId, targetId: one.targetId }),
        ),
      ).toBe(false);
    });

    it("reopen undoes a close: open again, without the decision", async () => {
      const r = await repo();
      const target = nextId();
      const one = report({ targetId: target, planId: target });
      const two = report({ targetId: target, planId: target, createdAt: at(3) });
      await r.insert(one);
      await r.insert(two);
      const claimed = await r.close(
        { targetType: "plan", targetId: target },
        {
          status: "dismissed",
          decidedBy: nextId(),
          action: "dismiss",
          decisionReason: null,
          decidedAt: at(9),
        },
      );
      expect(claimed.map((c) => c.id).sort()).toEqual([one.id, two.id].sort());
      // Mientras tanto, quien hizo la primera la vuelve a denunciar: queda la nueva, abierta.
      const again = report({
        reporterProfileId: one.reporterProfileId,
        targetId: target,
        planId: target,
        createdAt: at(10),
      });
      expect(await r.insert(again)).toBe(true);
      await r.reopen(claimed.map((c) => c.id));
      expect(await r.listOpenFor([{ targetType: "plan", targetId: target }])).toEqual([two, again]);
      expect(await r.listByReporter(one.reporterProfileId)).toEqual([again]);
    });

    it("lists a person's reports, decided too, and forgets them with their stop notices", async () => {
      const r = await repo();
      const ana = nextId();
      const old = report({ reporterProfileId: ana, createdAt: at(1) });
      const recent = report({ reporterProfileId: ana, createdAt: at(5) });
      const theirs = report();
      for (const x of [old, recent, theirs]) await r.insert(x);
      await r.close(
        { targetType: "plan", targetId: old.targetId },
        {
          status: "actioned",
          decidedBy: nextId(),
          action: "hide",
          decisionReason: "own",
          decidedAt: at(2),
        },
      );
      expect((await r.listByReporter(ana)).map((x) => [x.id, x.status])).toEqual([
        [recent.id, "open"],
        [old.id, "actioned"],
      ]);
      const notice = (profileId: string): StopNotice => ({
        id: nextId(),
        planId: nextId(),
        stopId: nextId(),
        profileId,
        kind: "closed",
        text: null,
        createdAt: at(1),
      });
      const other = nextId();
      const first = notice(ana);
      const second = {
        ...notice(ana),
        kind: "hours" as const,
        text: "Ahora abre a las diez",
        createdAt: at(3),
      };
      await r.insertStopNotice(first);
      await r.insertStopNotice(second);
      await r.insertStopNotice(notice(other));
      expect(await r.listStopNoticesBy(ana)).toEqual([second, first]);
      await r.forgetProfile(ana);
      expect(await r.listStopNoticesBy(ana)).toEqual([]);
      expect(await r.listByReporter(ana)).toEqual([]);
      expect(await r.countStopNoticesSince(ana, at(0))).toBe(0);
      expect(await r.listByReporter(theirs.reporterProfileId)).toEqual([theirs]);
      expect(await r.countStopNoticesSince(other, at(0))).toBe(1);
    });

    it("counts a person's reports since a time", async () => {
      const r = await repo();
      const reporter = nextId();
      await r.insert(report({ reporterProfileId: reporter, createdAt: at(0) }));
      await r.insert(report({ reporterProfileId: reporter, createdAt: at(10) }));
      await r.insert(report({ createdAt: at(10) }));
      expect(await r.countSince(reporter, at(5))).toBe(1);
      expect(await r.countSince(reporter, at(0))).toBe(2);
    });

    it("groups the open reports by thing, most reported first, then the oldest, with a cursor", async () => {
      const r = await repo();
      const [a, b, c] = [nextId(), nextId(), nextId()];
      // a: 2 denuncias (la primera a los 5 s); b: 2 (la primera a los 1 s); c: 1.
      await r.insert(report({ targetType: "review", targetId: a, planId: c, createdAt: at(5) }));
      await r.insert(report({ targetType: "review", targetId: a, planId: c, createdAt: at(6) }));
      await r.insert(report({ targetId: b, planId: b, createdAt: at(1) }));
      await r.insert(report({ targetId: b, planId: b, createdAt: at(7), reason: "other" }));
      await r.insert(report({ targetType: "list", targetId: c, planId: null, createdAt: at(0) }));
      // Una cerrada no cuenta.
      const closed = report({ targetType: "list", targetId: c, planId: null, createdAt: at(0) });
      await r.insert(closed);
      await r.close(
        { targetType: "list", targetId: c },
        {
          status: "dismissed",
          decidedBy: nextId(),
          action: "dismiss",
          decisionReason: null,
          decidedAt: at(20),
        },
      );
      await r.insert(report({ targetType: "list", targetId: c, planId: null, createdAt: at(30) }));

      const all = (await r.listOpenGroups({ limit: 100, after: null })).filter((g) =>
        ours(targetKeyOf(g.targetType, g.targetId)),
      );
      expect(all).toEqual([
        { targetType: "plan", targetId: b, planId: b, count: 2, firstAt: at(1) },
        { targetType: "review", targetId: a, planId: c, count: 2, firstAt: at(5) },
        { targetType: "list", targetId: c, planId: null, count: 1, firstAt: at(30) },
      ]);
      const first = all[0];
      if (!first) throw new Error("sin grupos");
      const after = {
        count: first.count,
        firstAt: first.firstAt,
        targetKey: targetKeyOf(first.targetType, first.targetId),
      };
      const next = (await r.listOpenGroups({ limit: 100, after })).filter((g) =>
        ours(targetKeyOf(g.targetType, g.targetId)),
      );
      expect(next.map((g) => g.targetId)).toEqual([a, c]);

      const open = await r.listOpenFor([
        { targetType: "plan", targetId: b },
        { targetType: "list", targetId: c },
      ]);
      expect(open.map((o) => [o.targetId, o.reason, o.createdAt])).toEqual([
        [b, "spam", at(1)],
        [b, "other", at(7)],
        [c, "spam", at(30)],
      ]);
      expect(await r.listOpenFor([])).toEqual([]);
    });

    it("closing returns the reporters once, writes the decision and leaves other things open", async () => {
      const r = await repo();
      const target = nextId();
      const other = report();
      const one = report({ targetId: target, planId: target });
      const two = report({ targetId: target, planId: target, createdAt: at(3) });
      await r.insert(one);
      await r.insert(two);
      await r.insert(other);
      const reviewer = nextId();
      const decision = {
        status: "actioned" as const,
        decidedBy: reviewer,
        action: "hide" as const,
        decisionReason: "photos",
        decidedAt: at(9),
      };
      const [first, second] = await Promise.all([
        r.close({ targetType: "plan", targetId: target }, decision),
        r.close({ targetType: "plan", targetId: target }, decision),
      ]);
      expect([...first, ...second].map((c) => c.reporterProfileId).sort()).toEqual(
        [one.reporterProfileId, two.reporterProfileId].sort(),
      );
      expect([...first, ...second].map((c) => c.id).sort()).toEqual([one.id, two.id].sort());
      expect(await r.listByReporter(one.reporterProfileId)).toEqual([
        {
          ...one,
          status: "actioned",
          decidedBy: reviewer,
          action: "hide",
          decisionReason: "photos",
          decidedAt: at(9),
        },
      ]);
      expect(await r.listOpenFor([{ targetType: "plan", targetId: target }])).toEqual([]);
      expect(await r.listOpenFor([{ targetType: "plan", targetId: other.targetId }])).toHaveLength(
        1,
      );
    });

    it("stores stop notices and counts them by person", async () => {
      const r = await repo();
      const profileId = nextId();
      const notice = (n: number): StopNotice => ({
        id: nextId(),
        planId: nextId(),
        stopId: nextId(),
        profileId,
        kind: "hours",
        text: n === 0 ? "Cierra a las 18" : null,
        createdAt: at(n),
      });
      await r.insertStopNotice(notice(0));
      await r.insertStopNotice(notice(10));
      expect(await r.countStopNoticesSince(profileId, at(5))).toBe(1);
      expect(await r.countStopNoticesSince(profileId, at(0))).toBe(2);
      expect(await r.countStopNoticesSince(nextId(), at(0))).toBe(0);
    });
  });
}
