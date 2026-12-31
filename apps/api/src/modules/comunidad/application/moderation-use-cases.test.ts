import { describe, expect, it } from "vitest";
import {
  ANA,
  LEO,
  LIST,
  MEDIA,
  PLAN,
  REVIEWER,
  TOM,
  TRIP,
  ZOE,
  setupModeracion,
} from "../testing/setup.js";
import { MODERATION_PAGE_SIZE, moderate, moderationQueue } from "./moderation-use-cases.js";
import { createReport } from "./report-use-cases.js";
import { createReview, deleteReview } from "./review-use-cases.js";

const code = (p: Promise<unknown>) =>
  p.then(
    () => "ok",
    (e: unknown) => {
      const { code, status } = e as { code?: string; status?: number };
      return `${code ?? "?"}:${String(status)}`;
    },
  );
const typesOf = (events: { type: string }[]) => events.map((e) => e.type);

/** La reseña de Ana, denunciada por Tom y por Leo. */
async function reportedReview() {
  const setup = setupModeracion();
  const review = await createReview(setup.reviewDeps, ANA, PLAN, {
    tripId: TRIP,
    stars: 1,
    tags: [],
    text: "Un plan malísimo, ".repeat(10),
    media: [],
  });
  await createReport(setup.deps, TOM, {
    targetType: "review",
    targetId: review.id,
    reason: "offensive",
    text: "Insulta",
  });
  await createReport(setup.deps, LEO, {
    targetType: "review",
    targetId: review.id,
    reason: "offensive",
  });
  setup.events.length = 0;
  return { ...setup, review, key: `review:${review.id}` };
}

describe("bandeja de moderación", () => {
  it("two people reporting the same review show one item with count 2 and no reporter", async () => {
    const { deps, review } = await reportedReview();
    const queue = await moderationQueue(deps, REVIEWER, {});
    expect(queue).toEqual({
      items: [
        {
          targetKey: `review:${review.id}`,
          targetType: "review",
          targetId: review.id,
          planId: PLAN,
          preview: "Un plan malísimo, ".repeat(10).trim().slice(0, 140),
          count: 2,
          reasons: [{ reason: "offensive", count: 2 }],
          texts: ["Insulta"],
          firstAt: new Date(deps.now()).toISOString(),
        },
      ],
      nextCursor: null,
    });
    const json = JSON.stringify(queue);
    expect(json).not.toContain(TOM);
    expect(json).not.toContain(LEO);
  });

  it("orders by count and then by the oldest, in pages", async () => {
    const { deps, clock } = setupModeracion();
    await createReport(deps, TOM, { targetType: "list", targetId: LIST, reason: "spam" });
    clock.now += 1000;
    await createReport(deps, TOM, { targetType: "plan", targetId: PLAN, reason: "spam" });
    await createReport(deps, LEO, { targetType: "plan", targetId: PLAN, reason: "false_info" });
    const queue = await moderationQueue(deps, REVIEWER, {});
    expect(queue.items.map((i) => [i.targetKey, i.preview, i.count])).toEqual([
      [`plan:${PLAN}`, "Kioto en 3 días", 2],
      [`list:${LIST}`, "Japón", 1],
    ]);
    expect(queue.items[0]?.reasons).toEqual([
      { reason: "false_info", count: 1 },
      { reason: "spam", count: 1 },
    ]);
    expect(MODERATION_PAGE_SIZE).toBe(20);
  });

  it("pages with a cursor", async () => {
    const { deps, targets } = setupModeracion();
    for (let i = 0; i < MODERATION_PAGE_SIZE + 1; i++) {
      const id = `30000000-0000-4000-8000-2${String(i).padStart(11, "0")}`;
      targets.addPlan(id, { title: `Plan ${String(i)}` });
      await createReport(deps, TOM, { targetType: "plan", targetId: id, reason: "spam" });
    }
    const first = await moderationQueue(deps, REVIEWER, {});
    expect(first.items).toHaveLength(MODERATION_PAGE_SIZE);
    expect(first.nextCursor).not.toBeNull();
    const second = await moderationQueue(deps, REVIEWER, { cursor: first.nextCursor as string });
    expect(second.items.map((i) => i.preview)).toEqual([`Plan ${String(MODERATION_PAGE_SIZE)}`]);
    expect(second.nextCursor).toBeNull();
  });

  it("someone who is not a reviewer gets a 404 for the queue and for deciding", async () => {
    const { deps, key } = await reportedReview();
    expect(await code(moderationQueue(deps, ZOE, {}))).toBe("NOT_FOUND:404");
    expect(await code(moderate(deps, ANA, key, { action: "dismiss" }))).toBe("NOT_FOUND:404");
  });

  it("hide on the review hides it, recomputes the rating, tells its author and both reporters, and closes both", async () => {
    const { deps, review, key, repo, events, reports } = await reportedReview();
    await moderate(deps, REVIEWER, key, { action: "hide", reason: "personal" });
    expect((await repo.findById(review.id))?.status).toBe("hidden");
    expect(events).toEqual([
      expect.objectContaining({
        type: "comunidad.PlanRatingChanged",
        planId: PLAN,
        average: null,
        count: 0,
      }),
      expect.objectContaining({
        type: "comunidad.ContentModerated",
        authorProfileId: ANA,
        targetType: "review",
        planId: PLAN,
        title: "Kioto en 3 días",
        reason: "personal",
      }),
      expect.objectContaining({ type: "comunidad.ReportResolved", reporterProfileIds: [TOM, LEO] }),
    ]);
    expect(JSON.stringify(events[1])).not.toContain(TOM);
    expect(await reports.listByReporter(TOM)).toEqual([
      expect.objectContaining({
        status: "actioned",
        decidedBy: REVIEWER,
        action: "hide",
        decisionReason: "personal",
      }),
    ]);
    expect((await reports.listByReporter(LEO))[0]?.status).toBe("actioned");
    expect((await moderationQueue(deps, REVIEWER, {})).items).toEqual([]);
    // Ya decidido: no queda nada que decidir.
    expect(await code(moderate(deps, REVIEWER, key, { action: "dismiss" }))).toBe("NOT_FOUND:404");
  });

  it("hide on a plan, a photo or a list goes to its module, with the rule", async () => {
    const { deps, targets, events } = setupModeracion();
    await createReport(deps, TOM, { targetType: "plan", targetId: PLAN, reason: "false_info" });
    await createReport(deps, TOM, {
      targetType: "plan_media",
      targetId: MEDIA,
      planId: PLAN,
      reason: "unwanted_person",
    });
    await createReport(deps, ANA, { targetType: "list", targetId: LIST, reason: "offensive" });
    events.length = 0;
    await moderate(deps, REVIEWER, `plan_media:${MEDIA}`, { action: "hide", reason: "personal" });
    await moderate(deps, REVIEWER, `plan:${PLAN}`, { action: "hide", reason: "own" });
    await moderate(deps, REVIEWER, `list:${LIST}`, { action: "hide", reason: "personal" });
    expect(targets.calls).toEqual([
      `hidePlanMedia:${PLAN}:${MEDIA}:personal`,
      `hidePlan:${PLAN}:own`,
      `hideList:${LIST}`,
    ]);
    expect(events.filter((e) => e.type === "comunidad.ContentModerated")).toEqual([
      expect.objectContaining({
        authorProfileId: ZOE,
        targetType: "plan_media",
        planId: PLAN,
        title: "Kioto en 3 días",
      }),
      expect.objectContaining({
        authorProfileId: ZOE,
        targetType: "plan",
        planId: PLAN,
        reason: "own",
      }),
      expect.objectContaining({
        authorProfileId: TOM,
        targetType: "list",
        planId: null,
        title: "Japón",
      }),
    ]);
  });

  it("hide without a rule is a 400 and touches nothing", async () => {
    const { deps, key, events } = await reportedReview();
    expect(await code(moderate(deps, REVIEWER, key, { action: "hide" }))).toBe(
      "INVALID_REQUEST:400",
    );
    expect(events).toEqual([]);
    expect((await moderationQueue(deps, REVIEWER, {})).items).toHaveLength(1);
  });

  it("dismiss closes without touching the thing or telling its author, and tells the reporters", async () => {
    const { deps, review, key, repo, events, reports } = await reportedReview();
    await moderate(deps, REVIEWER, key, { action: "dismiss" });
    expect((await repo.findById(review.id))?.status).toBe("visible");
    expect(typesOf(events)).toEqual(["comunidad.ReportResolved"]);
    expect(events[0]).toMatchObject({ reporterProfileIds: [TOM, LEO] });
    expect(await reports.listByReporter(LEO)).toEqual([
      expect.objectContaining({ status: "dismissed", action: "dismiss" }),
    ]);
  });

  it("if the action fails, its reports are opened again and the error goes on", async () => {
    const { deps, targets, events, reports } = setupModeracion();
    await createReport(deps, TOM, { targetType: "plan", targetId: PLAN, reason: "false_info" });
    events.length = 0;
    targets.hidePlan = () => Promise.reject(new Error("base caída"));
    await expect(
      moderate(deps, REVIEWER, `plan:${PLAN}`, { action: "hide", reason: "own" }),
    ).rejects.toThrow("base caída");
    expect(await reports.listByReporter(TOM)).toEqual([
      expect.objectContaining({
        status: "open",
        decidedBy: null,
        action: null,
        decisionReason: null,
        decidedAt: null,
      }),
    ]);
    expect((await moderationQueue(deps, REVIEWER, {})).items).toHaveLength(1);
    expect(events).toEqual([]);
  });

  it("if reopening fails too, that failure is logged and the action's error is the one that goes on", async () => {
    const { deps, targets, reports, logged } = setupModeracion();
    await createReport(deps, TOM, { targetType: "plan", targetId: PLAN, reason: "false_info" });
    targets.hidePlan = () => Promise.reject(new Error("base caída"));
    reports.reopen = () => Promise.reject(new Error("reabrir falló"));
    await expect(
      moderate(deps, REVIEWER, `plan:${PLAN}`, { action: "hide", reason: "own" }),
    ).rejects.toThrow("base caída");
    expect(logged).toEqual([
      {
        message: "comunidad: reopening reports after a failed moderation failed",
        error: "reabrir falló",
      },
    ]);
  });

  it("two decisions at once: the reports are claimed first, so only one acts and the other is a 404", async () => {
    const { deps, targets, events } = setupModeracion();
    await createReport(deps, TOM, { targetType: "plan", targetId: PLAN, reason: "false_info" });
    events.length = 0;
    const results = await Promise.all([
      code(moderate(deps, REVIEWER, `plan:${PLAN}`, { action: "dismiss" })),
      code(moderate(deps, REVIEWER, `plan:${PLAN}`, { action: "hide", reason: "own" })),
    ]);
    expect(results).toEqual(["ok", "NOT_FOUND:404"]);
    // Ganó «Descartar»: el plan no se tocó y nadie recibe «Hemos retirado…».
    expect(targets.calls).toEqual([]);
    expect(typesOf(events)).toEqual(["comunidad.ReportResolved"]);
  });

  it("hiding a review its author already deleted closes its reports without telling the author", async () => {
    const { deps, reviewDeps, review, key, events, reports } = await reportedReview();
    await deleteReview(reviewDeps, ANA, review.id);
    events.length = 0;
    await moderate(deps, REVIEWER, key, { action: "hide", reason: "personal" });
    expect(typesOf(events)).toEqual(["comunidad.ReportResolved"]);
    expect((await reports.listByReporter(TOM))[0]?.status).toBe("actioned");
    expect((await moderationQueue(deps, REVIEWER, {})).items).toEqual([]);
  });

  it("hiding a review that is no longer visible closes its reports without telling the author", async () => {
    const { deps, review, key, repo, events } = await reportedReview();
    // Su autora la borró después de que otra decisión la ocultara: queda vacía, con la marca.
    const stored = await repo.findById(review.id);
    if (!stored) throw new Error("sin reseña");
    await repo.update({ ...stored, status: "hidden", deletedByAuthor: true, text: null });
    await moderate(deps, REVIEWER, key, { action: "hide", reason: "personal" });
    expect(typesOf(events)).toEqual(["comunidad.ReportResolved"]);
    expect(await repo.findById(review.id)).toMatchObject({
      status: "hidden",
      deletedByAuthor: true,
    });
  });

  it("revoke_badge needs a rule and a plan (400); on a plan it removes the badge and tells its author", async () => {
    const { deps, key, targets, events, reports } = await reportedReview();
    const revoke = { action: "revoke_badge", reason: "photos" } as const;
    expect(await code(moderate(deps, REVIEWER, key, revoke))).toBe("INVALID_REQUEST:400");
    await createReport(deps, TOM, { targetType: "plan", targetId: PLAN, reason: "not_own_photos" });
    events.length = 0;
    expect(await code(moderate(deps, REVIEWER, `plan:${PLAN}`, { action: "revoke_badge" }))).toBe(
      "INVALID_REQUEST:400",
    );
    expect(targets.calls).toEqual([]);
    await moderate(deps, REVIEWER, `plan:${PLAN}`, revoke);
    expect(targets.calls).toEqual([`revokeBadge:${PLAN}`]);
    expect(targets.plans.get(PLAN)?.verified).toBe(false);
    expect(events).toEqual([
      expect.objectContaining({
        type: "comunidad.ContentModerated",
        authorProfileId: ZOE,
        targetType: "badge",
        planId: PLAN,
        title: "Kioto en 3 días",
        reason: "photos",
      }),
      expect.objectContaining({ type: "comunidad.ReportResolved", reporterProfileIds: [TOM] }),
    ]);
    expect(JSON.stringify(events[0])).not.toContain(TOM);
    // Sin insignia ya no hay nada que quitar.
    await createReport(deps, LEO, { targetType: "plan", targetId: PLAN, reason: "not_own_photos" });
    expect(await code(moderate(deps, REVIEWER, `plan:${PLAN}`, revoke))).toBe(
      "INVALID_REQUEST:409",
    );
    // La denuncia de Leo vuelve a estar abierta: aún se puede decidir otra cosa.
    expect((await reports.listByReporter(LEO))[0]?.status).toBe("open");
  });

  it("a key with no open reports, or malformed, is a 404 or a 400", async () => {
    const { deps } = setupModeracion();
    expect(await code(moderate(deps, REVIEWER, `plan:${PLAN}`, { action: "dismiss" }))).toBe(
      "NOT_FOUND:404",
    );
    expect(await code(moderate(deps, REVIEWER, "plan:nada", { action: "dismiss" }))).toBe(
      "INVALID_REQUEST:400",
    );
  });
});
