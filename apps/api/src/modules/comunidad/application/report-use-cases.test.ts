import { COMMUNITY_RULES, REPORT_REASONS, REPORT_TARGETS, STOP_NOTICE_KINDS } from "@app/contracts";
import { describe, expect, it } from "vitest";
import {
  COMMUNITY_RULE_VALUES,
  REPORT_REASON_VALUES,
  REPORT_TARGET_VALUES,
  STOP_NOTICE_KIND_VALUES,
} from "../domain/report.js";
import {
  ANA,
  HIDDEN_PLAN,
  LEO,
  LIST,
  MEDIA,
  PLAN,
  REVIEWER,
  TOM,
  TRIP,
  setupModeracion,
} from "../testing/setup.js";
import { moderate } from "./moderation-use-cases.js";
import { REPORTS_PER_DAY, createReport } from "./report-use-cases.js";
import { createReview } from "./review-use-cases.js";

const code = (p: Promise<unknown>) =>
  p.then(
    () => "ok",
    (e: unknown) => {
      const { code, status } = e as { code?: string; status?: number };
      return `${code ?? "?"}:${String(status)}`;
    },
  );
const UNKNOWN = "90000000-0000-4000-8000-0000000000ff";

describe("denuncias", () => {
  it("the domain copies match the contracts", () => {
    expect(REPORT_TARGET_VALUES).toEqual(REPORT_TARGETS);
    expect(REPORT_REASON_VALUES).toEqual(REPORT_REASONS);
    expect(COMMUNITY_RULE_VALUES).toEqual(COMMUNITY_RULES);
    expect(STOP_NOTICE_KIND_VALUES).toEqual(STOP_NOTICE_KINDS);
  });

  it("a reason of another type is a 400 and saves nothing", async () => {
    const { deps, reports } = setupModeracion();
    expect(
      await code(
        // La validación HTTP ya lo para; el caso de uso tampoco se fía.
        createReport(deps, LEO, {
          targetType: "plan",
          targetId: PLAN,
          reason: "not_traveled",
        } as never),
      ),
    ).toBe("INVALID_REQUEST:400");
    expect(await reports.countSince(LEO, new Date(0))).toBe(0);
  });

  it("repeating the same report returns the existing one and does not add up", async () => {
    const { deps, reports } = setupModeracion();
    const input = {
      targetType: "plan",
      targetId: PLAN,
      reason: "false_info",
      text: " Copiado ",
    } as const;
    const first = await createReport(deps, LEO, input);
    expect(first.created).toBe(true);
    expect(first.report).toMatchObject({
      targetType: "plan",
      targetId: PLAN,
      planId: PLAN,
      text: "Copiado",
    });
    expect(first.report).not.toHaveProperty("reporterProfileId");
    const again = await createReport(deps, LEO, { ...input, reason: "spam" });
    expect(again).toEqual({ created: false, report: first.report });
    expect(await reports.listOpenFor([{ targetType: "plan", targetId: PLAN }])).toHaveLength(1);
  });

  it("once decided, reporting the same thing again opens a new one (it came back after a removal)", async () => {
    const { deps, reports } = setupModeracion();
    const input = { targetType: "plan", targetId: PLAN, reason: "false_info" } as const;
    const first = await createReport(deps, LEO, input);
    await moderate(deps, REVIEWER, `plan:${PLAN}`, { action: "dismiss" });
    const again = await createReport(deps, LEO, input);
    expect(again.created).toBe(true);
    expect(again.report.id).not.toBe(first.report.id);
    expect(await reports.listOpenFor([{ targetType: "plan", targetId: PLAN }])).toHaveLength(1);
    // Con esa abierta, repetirla devuelve la abierta.
    expect(await createReport(deps, LEO, input)).toEqual({ created: false, report: again.report });
  });

  it("two identical reports at once leave one row", async () => {
    const { deps, reports } = setupModeracion();
    const input = { targetType: "plan", targetId: PLAN, reason: "spam" } as const;
    const both = await Promise.all([
      createReport(deps, LEO, input),
      createReport(deps, LEO, input),
    ]);
    expect(both.map((b) => b.created).sort()).toEqual([false, true]);
    expect(both[0].report.id).toBe(both[1].report.id);
    expect(await reports.listOpenFor([{ targetType: "plan", targetId: PLAN }])).toHaveLength(1);
  });

  it("only what is seen publicly can be reported: hidden plan, foreign photo or unknown thing, 404", async () => {
    const { deps } = setupModeracion();
    expect(
      await code(
        createReport(deps, LEO, { targetType: "plan", targetId: HIDDEN_PLAN, reason: "spam" }),
      ),
    ).toBe("NOT_FOUND:404");
    expect(
      await code(
        createReport(deps, LEO, {
          targetType: "plan_media",
          targetId: UNKNOWN,
          planId: PLAN,
          reason: "other",
        }),
      ),
    ).toBe("NOT_FOUND:404");
    expect(
      await code(
        createReport(deps, LEO, { targetType: "review", targetId: UNKNOWN, reason: "spam" }),
      ),
    ).toBe("NOT_FOUND:404");
    expect(
      await code(
        createReport(deps, LEO, { targetType: "list", targetId: UNKNOWN, reason: "spam" }),
      ),
    ).toBe("NOT_FOUND:404");
    const photo = await createReport(deps, LEO, {
      targetType: "plan_media",
      targetId: MEDIA,
      planId: PLAN,
      reason: "unwanted_person",
    });
    expect(photo.report.planId).toBe(PLAN);
    const list = await createReport(deps, LEO, {
      targetType: "list",
      targetId: LIST,
      planId: PLAN,
      reason: "spam",
    });
    expect(list.report.planId).toBeNull();
  });

  it("a review is reported with its plan; a hidden one no longer can be", async () => {
    const { deps, reviewDeps, repo } = setupModeracion();
    const review = await createReview(reviewDeps, ANA, PLAN, {
      tripId: TRIP,
      stars: 1,
      tags: [],
      text: "Fatal",
      media: [],
    });
    const done = await createReport(deps, TOM, {
      targetType: "review",
      targetId: review.id,
      reason: "offensive",
    });
    expect(done.report.planId).toBe(PLAN);
    const stored = await repo.findById(review.id);
    if (!stored) throw new Error("sin reseña");
    await repo.update({ ...stored, status: "hidden" });
    expect(
      await code(
        createReport(deps, LEO, { targetType: "review", targetId: review.id, reason: "spam" }),
      ),
    ).toBe("NOT_FOUND:404");
  });

  it("the 31st report of the day is a 429; after 24 h there is room again", async () => {
    const { deps, targets, clock } = setupModeracion();
    const plans = Array.from(
      { length: REPORTS_PER_DAY + 1 },
      (_, i) => `30000000-0000-4000-8000-1${String(i).padStart(11, "0")}`,
    );
    for (const id of plans) targets.addPlan(id, { title: id });
    for (const id of plans.slice(0, REPORTS_PER_DAY)) {
      await createReport(deps, LEO, { targetType: "plan", targetId: id, reason: "spam" });
    }
    const last = {
      targetType: "plan",
      targetId: plans[REPORTS_PER_DAY] as string,
      reason: "spam",
    } as const;
    expect(REPORTS_PER_DAY).toBe(30);
    expect(await code(createReport(deps, LEO, last))).toBe("RATE_LIMITED:429");
    // Repetir una de hoy sigue devolviendo la suya.
    expect((await createReport(deps, LEO, { ...last, targetId: plans[0] as string })).created).toBe(
      false,
    );
    clock.now += 24 * 60 * 60 * 1000 + 1;
    expect((await createReport(deps, LEO, last)).created).toBe(true);
  });
});
