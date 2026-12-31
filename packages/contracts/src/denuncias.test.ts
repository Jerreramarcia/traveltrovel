import { describe, expect, it } from "vitest";
import {
  COMMUNITY_RULES,
  CreateReportInputSchema,
  ModerateInputSchema,
  ModerationQueueSchema,
  REPORT_REASONS,
  REPORT_TARGETS,
  STOP_NOTICE_KINDS,
  StopNoticeInputSchema,
  createReportRoute,
  createStopNoticeRoute,
  moderateRoute,
  moderationQueueRoute,
} from "./index.js";

const id = "8f14e45f-ceea-4e67-a1b4-0d7b7f0c3a11";
const planId = "8f14e45f-ceea-4e67-a1b4-0d7b7f0c3a12";

describe("denuncias y moderación (fase 6b)", () => {
  it("fixes the targets, the reasons by type, the rules and the notice kinds", () => {
    expect(REPORT_TARGETS).toEqual(["plan", "plan_media", "review", "list"]);
    expect(REPORT_REASONS).toEqual({
      plan: ["false_info", "not_own_photos", "offensive", "spam", "other"],
      plan_media: ["unwanted_person", "not_own_photo", "offensive", "other"],
      review: ["not_traveled", "offensive", "spam", "other"],
      list: ["offensive", "spam", "other"],
    });
    // Las mismas claves que `planes.mine.rules.items` de es.json (boceto 63).
    expect(COMMUNITY_RULES).toEqual(["own", "photos", "prices", "personal", "affiliate"]);
    expect(STOP_NOTICE_KINDS).toEqual(["closed", "hours", "price", "other"]);
  });

  it("accepts only the reasons of each type, up to 500 characters, and planId with a photo", () => {
    const ok = (v: unknown) => CreateReportInputSchema.safeParse(v).success;
    expect(ok({ targetType: "plan", targetId: id, reason: "false_info" })).toBe(true);
    expect(ok({ targetType: "plan", targetId: id, reason: "not_traveled" })).toBe(false);
    expect(ok({ targetType: "review", targetId: id, reason: "not_traveled", text: null })).toBe(
      true,
    );
    expect(ok({ targetType: "list", targetId: id, reason: "false_info" })).toBe(false);
    expect(ok({ targetType: "plan_media", targetId: id, reason: "unwanted_person" })).toBe(false);
    expect(ok({ targetType: "plan_media", targetId: id, planId, reason: "unwanted_person" })).toBe(
      true,
    );
    expect(ok({ targetType: "plan", targetId: id, reason: "spam", text: "x".repeat(500) })).toBe(
      true,
    );
    expect(ok({ targetType: "plan", targetId: id, reason: "spam", text: "x".repeat(501) })).toBe(
      false,
    );
    expect(ok({ targetType: "user", targetId: id, reason: "spam" })).toBe(false);
  });

  it("hide and revoke_badge need a rule; dismiss does not", () => {
    const ok = (v: unknown) => ModerateInputSchema.safeParse(v).success;
    expect(ok({ action: "hide", reason: "photos" })).toBe(true);
    expect(ok({ action: "hide" })).toBe(false);
    expect(ok({ action: "hide", reason: "rude" })).toBe(false);
    expect(ok({ action: "dismiss" })).toBe(true);
    expect(ok({ action: "revoke_badge" })).toBe(false);
    expect(ok({ action: "revoke_badge", reason: "photos" })).toBe(true);
    expect(ok({ action: "delete" })).toBe(false);
  });

  it("the queue carries no reporter, and a notice has a known kind and up to 500 characters", () => {
    const item = {
      targetKey: `review:${id}`,
      targetType: "review",
      targetId: id,
      planId,
      preview: "Muy mal",
      count: 2,
      reasons: [{ reason: "offensive", count: 2 }],
      texts: ["Insulta"],
      firstAt: "2027-10-20T12:00:00.000Z",
    };
    const parsed = ModerationQueueSchema.parse({
      items: [{ ...item, reporterProfileId: id }],
      nextCursor: null,
    });
    expect(parsed.items[0]).toEqual(item);
    expect(StopNoticeInputSchema.safeParse({ kind: "hours" }).success).toBe(true);
    expect(StopNoticeInputSchema.safeParse({ kind: "moved" }).success).toBe(false);
    expect(StopNoticeInputSchema.safeParse({ kind: "other", text: "x".repeat(501) }).success).toBe(
      false,
    );
  });

  it("documents the routes: reporting and notices need a session, the queue is for reviewers", () => {
    expect(createReportRoute.path).toBe("/v1/denuncias");
    expect(createReportRoute.security).toEqual([{ bearerAuth: [] }]);
    expect(Object.keys(createReportRoute.responses)).toEqual(
      expect.arrayContaining(["200", "201", "400", "401", "404", "429"]),
    );
    expect(moderationQueueRoute.path).toBe("/v1/revision/denuncias");
    expect(moderateRoute.path).toBe("/v1/revision/denuncias/{targetKey}");
    expect(createStopNoticeRoute.path).toBe("/v1/planes/{planId}/paradas/{stopId}/aviso");
    expect(Object.keys(createStopNoticeRoute.responses)).toEqual(
      expect.arrayContaining(["201", "400", "401", "403", "404", "429"]),
    );
  });
});
