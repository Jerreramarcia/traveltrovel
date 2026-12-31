import { describe, expect, it } from "vitest";
import {
  checkModeration,
  decodeGroupCursor,
  encodeGroupCursor,
  normalizeReport,
  normalizeStopNotice,
  parseTargetKey,
  previewOf,
  targetKeyOf,
} from "./report.js";

const ID = "8f14e45f-ceea-4e67-a1b4-0d7b7f0c3a11";
const PLAN = "8f14e45f-ceea-4e67-a1b4-0d7b7f0c3a12";
const code = (fn: () => unknown) => {
  try {
    fn();
    return "ok";
  } catch (e) {
    const { code, status } = e as { code?: string; status?: number };
    return `${code ?? "?"}:${String(status)}`;
  }
};

describe("denuncias: dominio", () => {
  it("only the reasons of each type; the text is trimmed, empty is null and at most 500", () => {
    expect(
      normalizeReport({ targetType: "plan", targetId: ID, reason: "false_info", text: "  ok  " }),
    ).toEqual({ targetType: "plan", targetId: ID, planId: ID, reason: "false_info", text: "ok" });
    expect(
      code(() => normalizeReport({ targetType: "plan", targetId: ID, reason: "not_traveled" })),
    ).toBe("INVALID_REQUEST:400");
    expect(
      code(() => normalizeReport({ targetType: "list", targetId: ID, reason: "false_info" })),
    ).toBe("INVALID_REQUEST:400");
    expect(
      normalizeReport({
        targetType: "list",
        targetId: ID,
        planId: PLAN,
        reason: "spam",
        text: " ",
      }),
    ).toEqual({ targetType: "list", targetId: ID, planId: null, reason: "spam", text: null });
    expect(
      code(() =>
        normalizeReport({
          targetType: "plan",
          targetId: ID,
          reason: "spam",
          text: "x".repeat(501),
        }),
      ),
    ).toBe("INVALID_REQUEST:400");
    // Una foto necesita su plan; una reseña lo saca la API de la propia reseña.
    expect(
      code(() => normalizeReport({ targetType: "plan_media", targetId: ID, reason: "other" })),
    ).toBe("INVALID_REQUEST:400");
    expect(
      normalizeReport({ targetType: "plan_media", targetId: ID, planId: PLAN, reason: "other" })
        .planId,
    ).toBe(PLAN);
    expect(
      normalizeReport({ targetType: "review", targetId: ID, planId: PLAN, reason: "other" }).planId,
    ).toBeNull();
  });

  it("targetKey is <type>:<id> and nothing else parses", () => {
    expect(targetKeyOf("plan_media", ID)).toBe(`plan_media:${ID}`);
    expect(parseTargetKey(`review:${ID}`)).toEqual({ targetType: "review", targetId: ID });
    expect(code(() => parseTargetKey(`user:${ID}`))).toBe("INVALID_REQUEST:400");
    expect(code(() => parseTargetKey("review:nope"))).toBe("INVALID_REQUEST:400");
  });

  it("hide and revoke_badge need a rule; revoke_badge only on a plan; dismiss always", () => {
    expect(
      code(() => {
        checkModeration("hide", undefined, "review");
      }),
    ).toBe("INVALID_REQUEST:400");
    expect(
      code(() => {
        checkModeration("hide", "rude", "review");
      }),
    ).toBe("INVALID_REQUEST:400");
    expect(
      code(() => {
        checkModeration("hide", "photos", "review");
      }),
    ).toBe("ok");
    expect(
      code(() => {
        checkModeration("revoke_badge", "photos", "review");
      }),
    ).toBe("INVALID_REQUEST:400");
    expect(
      code(() => {
        checkModeration("revoke_badge", undefined, "plan");
      }),
    ).toBe("INVALID_REQUEST:400");
    expect(
      code(() => {
        checkModeration("revoke_badge", "rude", "plan");
      }),
    ).toBe("INVALID_REQUEST:400");
    expect(
      code(() => {
        checkModeration("revoke_badge", "photos", "plan");
      }),
    ).toBe("ok");
    expect(
      code(() => {
        checkModeration("dismiss", undefined, "list");
      }),
    ).toBe("ok");
  });

  it("the preview never needs the reporter: title, 140 characters of the review, list or photo", () => {
    expect(previewOf("plan", { title: "Kioto" })).toBe("Kioto");
    expect(previewOf("plan_media", { title: "Kioto" })).toBe("Foto de Kioto");
    expect(previewOf("list", { title: "Portugal" })).toBe("Portugal");
    expect(previewOf("review", { title: "Kioto", text: "x".repeat(200) })).toBe("x".repeat(140));
    expect(previewOf("review", { title: "Kioto", text: null })).toBe("Reseña de Kioto");
  });

  it("the queue cursor goes and comes back; garbage is a 400", () => {
    const cursor = {
      count: 3,
      firstAt: new Date("2027-10-20T12:00:00.123Z"),
      targetKey: `plan:${ID}`,
    };
    expect(decodeGroupCursor(encodeGroupCursor(cursor))).toEqual(cursor);
    expect(code(() => decodeGroupCursor("basura"))).toBe("INVALID_REQUEST:400");
  });

  it("a stop notice has a known kind and up to 500 characters", () => {
    expect(normalizeStopNotice({ kind: "hours", text: "  Cierra a las 18  " })).toEqual({
      kind: "hours",
      text: "Cierra a las 18",
    });
    expect(normalizeStopNotice({ kind: "closed" })).toEqual({ kind: "closed", text: null });
    expect(code(() => normalizeStopNotice({ kind: "moved" }))).toBe("INVALID_REQUEST:400");
    expect(code(() => normalizeStopNotice({ kind: "other", text: "x".repeat(501) }))).toBe(
      "INVALID_REQUEST:400",
    );
  });
});
