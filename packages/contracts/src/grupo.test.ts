import { describe, expect, it } from "vitest";
import { ERROR_CODES } from "./errors.js";
import {
  InvitationLinkPutSchema,
  InvitationPersonalCreateSchema,
  InvitationTokenParamsSchema,
  LeaveTripSchema,
  UncountedTravelerCreateSchema,
} from "./grupo.js";
import { NotificationSchema } from "./notificaciones.js";
import { TripSummarySchema } from "./viajes.js";

describe("InvitationTokenParamsSchema", () => {
  it("accepts 22 url-safe chars and rejects 21", () => {
    expect(InvitationTokenParamsSchema.safeParse({ token: "A".repeat(22) }).success).toBe(true);
    expect(InvitationTokenParamsSchema.safeParse({ token: "aB3_-".repeat(4) + "xy" }).success).toBe(
      true,
    );
    expect(InvitationTokenParamsSchema.safeParse({ token: "A".repeat(21) }).success).toBe(false);
    expect(InvitationTokenParamsSchema.safeParse({ token: "A".repeat(23) }).success).toBe(false);
    expect(InvitationTokenParamsSchema.safeParse({ token: "A".repeat(21) + "!" }).success).toBe(
      false,
    );
  });
});

describe("InvitationPersonalCreateSchema", () => {
  it("rejects empty and 61-char names", () => {
    expect(
      InvitationPersonalCreateSchema.safeParse({ inviteeName: "", role: "traveler" }).success,
    ).toBe(false);
    expect(
      InvitationPersonalCreateSchema.safeParse({ inviteeName: "x".repeat(61), role: "traveler" })
        .success,
    ).toBe(false);
    expect(
      InvitationPersonalCreateSchema.safeParse({ inviteeName: "x".repeat(60), role: "viewer" })
        .success,
    ).toBe(true);
  });
});

describe("InvitationLinkPutSchema", () => {
  it("rejects guest and organizer roles", () => {
    expect(InvitationLinkPutSchema.safeParse({ role: "guest" }).success).toBe(false);
    expect(InvitationLinkPutSchema.safeParse({ role: "organizer" }).success).toBe(false);
    expect(InvitationLinkPutSchema.safeParse({ role: "viewer" }).success).toBe(true);
  });
});

describe("UncountedTravelerCreateSchema", () => {
  it("limits name and contact", () => {
    expect(UncountedTravelerCreateSchema.safeParse({ name: "" }).success).toBe(false);
    expect(UncountedTravelerCreateSchema.safeParse({ name: "Ana" }).success).toBe(true);
    expect(
      UncountedTravelerCreateSchema.safeParse({ name: "Ana", contact: "x".repeat(121) }).success,
    ).toBe(false);
  });
});

describe("LeaveTripSchema", () => {
  it("takes an optional uuid", () => {
    expect(LeaveTripSchema.safeParse({}).success).toBe(true);
    expect(LeaveTripSchema.safeParse({ newOrganizerParticipantId: "nope" }).success).toBe(false);
  });
});

describe("NotificationSchema", () => {
  it("rejects an unknown type", () => {
    const base = {
      id: "8f14e45f-ceea-4e67-a1b4-0d7b7f0c3a11",
      tripId: null,
      planId: null,
      tripName: "París",
      actorName: null,
      role: null,
      detail: null,
      createdAt: "2026-12-22T10:00:00.000Z",
      read: false,
    };
    expect(NotificationSchema.safeParse({ ...base, type: "plan_changed" }).success).toBe(true);
    expect(NotificationSchema.safeParse({ ...base, type: "otra" }).success).toBe(false);
  });

  it("knows the community types, carries the plan and the subtype and stop in its detail", () => {
    const base = {
      id: "8f14e45f-ceea-4e67-a1b4-0d7b7f0c3a11",
      tripId: null,
      planId: "8f14e45f-ceea-4e67-a1b4-0d7b7f0c3a12",
      tripName: "Kioto en 3 días",
      actorName: null,
      role: null,
      createdAt: "2026-12-22T10:00:00.000Z",
      read: false,
    };
    const detail = {
      text: "Fushimi Inari",
      amount: null,
      count: null,
      subjectName: null,
      kind: "closed",
      stopId: "8f14e45f-ceea-4e67-a1b4-0d7b7f0c3a13",
      note: "Cerrado por obras",
    };
    for (const type of [
      "review_created",
      "badge_granted",
      "badge_denied",
      "content_moderated",
      "report_resolved",
      "stop_notice",
      "review_prompt",
      "media_removed_account_deleted",
    ]) {
      expect(NotificationSchema.safeParse({ ...base, type, detail }).success).toBe(true);
    }
    const withoutPlan: Record<string, unknown> = { ...base };
    delete withoutPlan["planId"];
    expect(
      NotificationSchema.safeParse({ ...withoutPlan, type: "stop_notice", detail }).success,
    ).toBe(false);
    const withoutKind: Record<string, unknown> = { ...detail };
    delete withoutKind["kind"];
    expect(
      NotificationSchema.safeParse({ ...base, type: "stop_notice", detail: withoutKind }).success,
    ).toBe(false);
  });
});

describe("TripSummarySchema", () => {
  it("requires myRole", () => {
    const summary = {
      id: "8f14e45f-ceea-4e67-a1b4-0d7b7f0c3a11",
      name: "París",
      destination: { name: "París", address: null, lat: 1, lng: 1, source: "search", ref: null },
      timeZone: "Europe/Paris",
      startDate: "2026-10-14",
      endDate: "2026-10-17",
      status: "upcoming",
      archived: false,
      dayCount: 4,
      stopCount: 0,
      currency: "EUR",
    };
    expect(TripSummarySchema.safeParse(summary).success).toBe(false);
    expect(TripSummarySchema.safeParse({ ...summary, myRole: "viewer" }).success).toBe(true);
    expect(TripSummarySchema.safeParse({ ...summary, myRole: "spender" }).success).toBe(true);
    expect(TripSummarySchema.safeParse({ ...summary, myRole: "guest" }).success).toBe(false);
  });
});

describe("ERROR_CODES", () => {
  it("includes the group codes", () => {
    for (const code of ["INVITATION_EXPIRED", "ORGANIZER_MUST_TRANSFER", "LAST_ACCOUNT_MEMBER"]) {
      expect(ERROR_CODES).toContain(code);
    }
  });
});
