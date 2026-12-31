import {
  InvitationSchema,
  NOTIFICATION_PAGE_SIZE,
  NotificationPageSchema,
  TravelersSchema,
  TripSchema,
  UnreadCountSchema,
} from "@app/contracts";
import { describe, expect, it } from "vitest";
import { createApp } from "../../../app.js";
import { testConfig, testIdentidad } from "../../../test-support.js";
import type { ExpenseAdded, PaymentReminded } from "../../gastos/index.js";
import type { GuestClaimed } from "../../grupo/index.js";
import type {
  ContentModerated,
  ReportResolved,
  ReviewCreated,
  ReviewPromptDue,
  StopNoticeCreated,
} from "../../comunidad/index.js";
import type { AccountDeleted } from "../../identidad/index.js";
import type {
  BadgeDenied,
  BadgeGranted,
  MediaRemovedAccountDeleted,
  PlanApproved,
  PlanRejected,
} from "../../planes/index.js";
import { InMemorySettingsRepository } from "../../sistema/index.js";
import type { Notification } from "../domain/notification.js";

const PASSWORD = "clave-segura-1";
const DOCS = ["terminos-uso@2026-12-19", "privacidad@2026-12-19", "mayoria-edad@2026-12-19"];
const MINUTE = 60 * 1000;
const TRIP = {
  name: "Japón",
  destination: {
    name: "Kioto",
    address: "Japón",
    lat: 35.0116,
    lng: 135.7681,
    source: "search",
    ref: null,
  },
  startDate: "2026-10-14",
  endDate: "2026-10-17",
};

async function setup() {
  const identidad = testIdentidad();
  identidad.clock.now = Date.parse("2026-09-01T10:00:00Z");
  const logged: Array<{ msg: string; fields?: Record<string, unknown> }> = [];
  const app = createApp({
    config: testConfig(),
    settings: new InMemorySettingsRepository("0.1.0"),
    errorReporter: { capture() {} },
    logger: {
      info() {},
      error(msg, fields) {
        logged.push({ msg, ...(fields ? { fields } : {}) });
      },
    },
    ...identidad,
    now: () => identidad.clock.now,
  });

  const call = async (method: string, path: string, token?: string, body?: unknown) =>
    await app.request(path, {
      method,
      headers: {
        "cf-connecting-ip": "203.0.113.7",
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });

  async function person(email: string, name: string) {
    await call("POST", "/v1/identidad/registro", undefined, {
      name,
      email,
      password: PASSWORD,
      acceptedDocuments: DOCS,
    });
    await call("POST", "/v1/identidad/verificar", undefined, {
      email,
      code: identidad.auth.readCode(email),
    });
    const session = await identidad.auth.signIn(email, PASSWORD);
    if (!session.ok) throw new Error("signIn falló");
    const me = await call("GET", "/v1/perfil/yo", session.value.accessToken);
    return { token: session.value.accessToken, profileId: (await me.json<{ id: string }>()).id };
  }

  const ana = await person("ana@example.test", "Ana");
  const tom = await person("tom@example.test", "Tomás");
  const lia = await person("lia@example.test", "Lía");
  const trip = TripSchema.parse(await (await call("POST", "/v1/viajes", ana.token, TRIP)).json());
  const base = `/v1/viajes/${trip.id}`;

  /** Entra por el enlace general con el rol dado. */
  const join = async (who: { token: string }, role: "traveler" | "viewer" = "traveler") => {
    const put = await call("PUT", `${base}/invitaciones/enlace`, ana.token, { role });
    const url = InvitationSchema.parse(await put.json()).url;
    const res = await call(
      "POST",
      `/v1/invitaciones/${url.slice(url.lastIndexOf("/") + 1)}/aceptar`,
      who.token,
    );
    expect(res.status).toBe(200);
  };
  const feed = async (who: { token: string }, cursor?: string) =>
    NotificationPageSchema.parse(
      await (
        await call("GET", `/v1/notificaciones${cursor ? `?cursor=${cursor}` : ""}`, who.token)
      ).json(),
    );
  return { ...identidad, app, call, logged, ana, tom, lia, trip, base, join, feed };
}

const sample = (
  recipient: string,
  i: number,
  overrides: Partial<Notification> = {},
): Notification => ({
  id: `00000000-0000-7000-8000-${String(i).padStart(12, "0")}`,
  recipientProfileId: recipient,
  type: "member_joined",
  tripId: null,
  planId: null,
  tripName: "Japón",
  actorProfileId: null,
  actorName: "Ana",
  role: null,
  detail: null,
  subjectProfileId: null,
  createdAt: new Date(Date.parse("2026-09-01T10:00:00Z") + i * 1000),
  readAt: null,
  ...overrides,
});

describe("notificaciones: who is told", () => {
  it("a MemberJoined in a trip with three members notifies the other two, not the author", async () => {
    const ctx = await setup();
    await ctx.join(ctx.tom);
    // Tom entró con Ana ya dentro: solo ella lo sabe.
    expect((await ctx.feed(ctx.ana)).items).toHaveLength(1);
    expect((await ctx.feed(ctx.tom)).items).toHaveLength(0);
    await ctx.join(ctx.lia);
    const forAna = (await ctx.feed(ctx.ana)).items.filter((n) => n.type === "member_joined");
    const forTom = (await ctx.feed(ctx.tom)).items;
    expect(forAna).toHaveLength(2);
    expect(forTom).toHaveLength(1);
    expect(forTom[0]).toMatchObject({ type: "member_joined", tripName: "Japón", actorName: "Lía" });
    expect((await ctx.feed(ctx.lia)).items).toHaveLength(0);
  });

  it("RoleChanged creates a single notice, for the target, with the role", async () => {
    const ctx = await setup();
    await ctx.join(ctx.tom);
    await ctx.join(ctx.lia);
    const members = TravelersSchema.parse(
      await (await ctx.call("GET", `${ctx.base}/viajeros`, ctx.ana.token)).json(),
    ).members;
    const target = members.find((m) => m.name === "Tomás");
    const res = await ctx.call(
      "PATCH",
      `${ctx.base}/viajeros/${target?.participantId ?? ""}`,
      ctx.ana.token,
      {
        role: "viewer",
      },
    );
    expect(res.status).toBe(200);
    const change = (n: { type: string }) => n.type === "role_changed";
    expect((await ctx.feed(ctx.tom)).items.filter(change)).toEqual([
      expect.objectContaining({ actorName: "Ana", role: "viewer", read: false }),
    ]);
    expect((await ctx.feed(ctx.lia)).items.filter(change)).toHaveLength(0);
    expect((await ctx.feed(ctx.ana)).items.filter(change)).toHaveLength(0);
  });

  it("MemberLeft notifies who stays, not who leaves", async () => {
    const ctx = await setup();
    await ctx.join(ctx.tom);
    ctx.clock.now += MINUTE;
    const res = await ctx.call("POST", `${ctx.base}/salir`, ctx.tom.token, {});
    expect(res.status).toBe(204);
    expect((await ctx.feed(ctx.ana)).items.map((n) => n.type)).toEqual([
      "member_left",
      "member_joined",
    ]);
    expect((await ctx.feed(ctx.tom)).items).toHaveLength(0);
  });

  it("a deleted trip notifies who was in it, except the author, with no trip to open", async () => {
    const ctx = await setup();
    await ctx.join(ctx.tom);
    expect((await ctx.call("DELETE", ctx.base, ctx.ana.token)).status).toBe(204);
    expect((await ctx.feed(ctx.tom)).items[0]).toMatchObject({
      type: "trip_deleted",
      tripId: null,
      tripName: "Japón",
      actorName: "Ana",
    });
    expect((await ctx.feed(ctx.ana)).items.filter((n) => n.type === "trip_deleted")).toHaveLength(
      0,
    );
  });

  it("declining a personal invitation notifies the organizer with the invitee's name", async () => {
    const ctx = await setup();
    const res = await ctx.call("POST", `${ctx.base}/invitaciones`, ctx.ana.token, {
      inviteeName: "Luis",
      role: "viewer",
    });
    const url = InvitationSchema.parse(await res.json()).url;
    const token = url.slice(url.lastIndexOf("/") + 1);
    expect((await ctx.call("POST", `/v1/invitaciones/${token}/rechazar`)).status).toBe(204);
    expect((await ctx.feed(ctx.ana)).items).toEqual([
      expect.objectContaining({ type: "invitation_declined", actorName: "Luis" }),
    ]);
  });
});

describe("notificaciones: gastos y fichas reclamadas", () => {
  type Ctx = Awaited<ReturnType<typeof setup>>;
  const expenseAdded = (
    ctx: Ctx,
    actor: { profileId: string },
    recipients: string[],
    over: Partial<ExpenseAdded> = {},
  ): ExpenseAdded => ({
    type: "gastos.ExpenseAdded",
    occurredAt: new Date(ctx.clock.now),
    tripId: ctx.trip.id,
    tripName: "Japón",
    expenseId: "00000000-0000-7000-8000-0000000000aa",
    description: "Cena",
    converted: { amountMinor: 4200, currency: "EUR" },
    actorProfileId: actor.profileId,
    recipientProfileIds: recipients,
    ...over,
  });
  const mine = async (ctx: Ctx, who: { profileId: string }, type: string) =>
    (await ctx.notificationRepository.listReceivedBy(who.profileId)).filter((n) => n.type === type);

  it("an ExpenseAdded notifies each recipient with the expense, never the author", async () => {
    const ctx = await setup();
    await ctx.join(ctx.tom);
    await ctx.events.publish(expenseAdded(ctx, ctx.tom, [ctx.ana.profileId, ctx.tom.profileId]));
    expect(await mine(ctx, ctx.tom, "expense_added")).toEqual([]);
    expect(await mine(ctx, ctx.lia, "expense_added")).toEqual([]);
    const seen = (await ctx.feed(ctx.ana)).items.filter((n) => n.type === "expense_added");
    expect(seen).toEqual([
      expect.objectContaining({
        actorName: "Tomás",
        tripId: ctx.trip.id,
        detail: {
          text: "Cena",
          amount: { amountMinor: 4200, currency: "EUR" },
          count: 1,
          subjectName: null,
          kind: null,
          stopId: null,
          note: null,
        },
      }),
    ]);
  });

  it("three ExpenseAdded in a row by the same author give one notice with count 3", async () => {
    const ctx = await setup();
    await ctx.join(ctx.tom);
    for (const description of ["Cena", "Taxi", "Museo"]) {
      await ctx.events.publish(expenseAdded(ctx, ctx.tom, [ctx.ana.profileId], { description }));
      ctx.clock.now += 3 * MINUTE;
    }
    const notices = await mine(ctx, ctx.ana, "expense_added");
    expect(notices).toHaveLength(1);
    expect(notices[0]?.detail).toEqual({
      text: null,
      amount: null,
      count: 3,
      subjectName: null,
      kind: null,
      stopId: null,
      note: null,
    });
    expect(notices[0]?.createdAt.getTime()).toBe(ctx.clock.now - 3 * MINUTE);
  });

  it("a grouped notice that was read becomes unread again", async () => {
    const ctx = await setup();
    await ctx.join(ctx.tom);
    await ctx.events.publish(expenseAdded(ctx, ctx.tom, [ctx.ana.profileId]));
    await ctx.notificationRepository.markAllRead(ctx.ana.profileId, new Date(ctx.clock.now));
    ctx.clock.now += MINUTE;
    await ctx.events.publish(expenseAdded(ctx, ctx.tom, [ctx.ana.profileId]));
    expect((await mine(ctx, ctx.ana, "expense_added"))[0]?.readAt).toBeNull();
  });

  it("another author or a gap over the window gives a separate notice", async () => {
    const ctx = await setup();
    await ctx.join(ctx.tom);
    await ctx.join(ctx.lia);
    await ctx.events.publish(expenseAdded(ctx, ctx.tom, [ctx.ana.profileId]));
    await ctx.events.publish(expenseAdded(ctx, ctx.lia, [ctx.ana.profileId]));
    ctx.clock.now += 31 * MINUTE;
    await ctx.events.publish(expenseAdded(ctx, ctx.tom, [ctx.ana.profileId]));
    expect(await mine(ctx, ctx.ana, "expense_added")).toHaveLength(3);
  });

  it("a PaymentReminded reaches only the debtor, with the creditor and the sender", async () => {
    const ctx = await setup();
    await ctx.join(ctx.tom);
    await ctx.join(ctx.lia);
    const event: PaymentReminded = {
      type: "gastos.PaymentReminded",
      occurredAt: new Date(ctx.clock.now),
      tripId: ctx.trip.id,
      tripName: "Japón",
      debtorProfileId: ctx.tom.profileId,
      creditorName: "Ana",
      creditorProfileId: ctx.ana.profileId,
      amount: { amountMinor: 1800, currency: "EUR" },
      actorProfileId: ctx.lia.profileId,
      actorName: "Lía",
    };
    await ctx.events.publish(event);
    expect(await mine(ctx, ctx.ana, "payment_reminder")).toEqual([]);
    expect(await mine(ctx, ctx.lia, "payment_reminder")).toEqual([]);
    expect((await ctx.feed(ctx.tom)).items.filter((n) => n.type === "payment_reminder")).toEqual([
      expect.objectContaining({
        type: "payment_reminder",
        actorName: "Lía",
        detail: {
          text: null,
          amount: { amountMinor: 1800, currency: "EUR" },
          count: null,
          subjectName: "Ana",
          kind: null,
          stopId: null,
          note: null,
        },
      }),
    ]);
  });

  describe("GuestClaimed", () => {
    const claimed = (ctx: Ctx): GuestClaimed => ({
      type: "grupo.GuestClaimed",
      occurredAt: new Date(ctx.clock.now),
      tripId: ctx.trip.id,
      tripName: "Japón",
      actorProfileId: ctx.lia.profileId,
      organizerProfileId: ctx.ana.profileId,
      guestName: "Luis",
      memberProfileId: ctx.lia.profileId,
    });

    it("tells the organizer which sheet was claimed and the rest of the group who joined", async () => {
      const ctx = await setup();
      await ctx.join(ctx.tom);
      await ctx.join(ctx.lia);
      const joinedBefore = {
        ana: (await mine(ctx, ctx.ana, "member_joined")).length,
        tom: (await mine(ctx, ctx.tom, "member_joined")).length,
      };
      await ctx.events.publish(claimed(ctx));
      const forAna = await mine(ctx, ctx.ana, "guest_claimed");
      expect(forAna).toEqual([
        expect.objectContaining({
          actorName: "Lía",
          detail: {
            text: null,
            amount: null,
            count: null,
            subjectName: "Luis",
            kind: null,
            stopId: null,
            note: null,
          },
        }),
      ]);
      // El organizador no recibe además el «se unió»; el resto del grupo sí.
      expect(await mine(ctx, ctx.ana, "member_joined")).toHaveLength(joinedBefore.ana);
      const forTom = await mine(ctx, ctx.tom, "member_joined");
      expect(forTom).toHaveLength(joinedBefore.tom + 1);
      expect(forTom).toContainEqual(
        expect.objectContaining({
          actorName: "Lía",
          detail: null,
          createdAt: new Date(ctx.clock.now),
        }),
      );
      expect(await mine(ctx, ctx.lia, "guest_claimed")).toEqual([]);
      expect(await mine(ctx, ctx.tom, "guest_claimed")).toEqual([]);
    });

    it("with only the organizer and the joiner, nobody else gets a joined notice", async () => {
      const ctx = await setup();
      await ctx.join(ctx.lia);
      const before = (await mine(ctx, ctx.ana, "member_joined")).length;
      await ctx.events.publish(claimed(ctx));
      expect(await mine(ctx, ctx.ana, "member_joined")).toHaveLength(before);
      expect(await mine(ctx, ctx.ana, "guest_claimed")).toHaveLength(1);
    });
  });

  it("deleting the creditor's account anonymizes the name in the reminder the debtor holds", async () => {
    const ctx = await setup();
    await ctx.join(ctx.tom);
    const reminded: PaymentReminded = {
      type: "gastos.PaymentReminded",
      occurredAt: new Date(ctx.clock.now),
      tripId: ctx.trip.id,
      tripName: "Japón",
      debtorProfileId: ctx.tom.profileId,
      creditorName: "Ana",
      creditorProfileId: ctx.ana.profileId,
      amount: { amountMinor: 700, currency: "EUR" },
      actorProfileId: ctx.ana.profileId,
      actorName: "Ana",
    };
    await ctx.events.publish(reminded);
    const deleted: AccountDeleted = {
      type: "identidad.AccountDeleted",
      occurredAt: new Date(ctx.clock.now),
      authId: "auth-ana",
      profileId: ctx.ana.profileId,
    };
    await ctx.events.publish(deleted);
    const seen = (await ctx.feed(ctx.tom)).items.filter((n) => n.type === "payment_reminder");
    expect(seen).toHaveLength(1);
    expect(seen[0]?.actorName).toBe("Antiguo miembro");
    expect(seen[0]?.detail?.subjectName).toBe("Antiguo miembro");
    expect(JSON.stringify(seen)).not.toContain("Ana");
  });

  it("deleting an account anonymizes it as actor of these notices", async () => {
    const ctx = await setup();
    await ctx.join(ctx.tom);
    await ctx.events.publish(expenseAdded(ctx, ctx.tom, [ctx.ana.profileId]));
    const reminded: PaymentReminded = {
      type: "gastos.PaymentReminded",
      occurredAt: new Date(ctx.clock.now),
      tripId: ctx.trip.id,
      tripName: "Japón",
      debtorProfileId: ctx.ana.profileId,
      creditorName: "Lía",
      creditorProfileId: ctx.lia.profileId,
      amount: { amountMinor: 500, currency: "EUR" },
      actorProfileId: ctx.tom.profileId,
      actorName: "Tomás",
    };
    await ctx.events.publish(reminded);
    const taken: GuestClaimed = {
      type: "grupo.GuestClaimed",
      occurredAt: new Date(ctx.clock.now),
      tripId: ctx.trip.id,
      tripName: "Japón",
      actorProfileId: ctx.tom.profileId,
      organizerProfileId: ctx.ana.profileId,
      guestName: "Luis",
      memberProfileId: ctx.tom.profileId,
    };
    await ctx.events.publish(taken);
    const deleted: AccountDeleted = {
      type: "identidad.AccountDeleted",
      occurredAt: new Date(ctx.clock.now),
      authId: "auth-tom",
      profileId: ctx.tom.profileId,
    };
    await ctx.events.publish(deleted);
    const stored = (await ctx.notificationRepository.listReceivedBy(ctx.ana.profileId)).filter(
      (n) => ["expense_added", "payment_reminder", "guest_claimed"].includes(n.type),
    );
    expect(stored.map((n) => n.type).sort()).toEqual([
      "expense_added",
      "guest_claimed",
      "payment_reminder",
    ]);
    for (const n of stored) {
      expect(n.actorName).toBe("Antiguo miembro");
      expect(n.actorProfileId).toBeNull();
    }
    // La ficha reclamada: el nombre de la ficha era el de quien borró la cuenta.
    const claimed = stored.find((n) => n.type === "guest_claimed");
    expect(claimed?.detail?.subjectName).toBe("Antiguo miembro");
    expect(JSON.stringify(stored)).not.toContain("Luis");
  });
});

describe("notificaciones: avisos de planes y comunidad", () => {
  type Ctx = Awaited<ReturnType<typeof setup>>;
  const PLAN = "00000000-0000-7000-8000-0000000000b1";
  const STOP = "00000000-0000-7000-8000-0000000000b2";
  const TITLE = "Kioto en 3 días";
  const at = (ctx: Ctx) => new Date(ctx.clock.now);
  const none = {
    text: null,
    amount: null,
    count: null,
    subjectName: null,
    kind: null,
    stopId: null,
    note: null,
  };
  /** Lo que ve en la API quien lo recibe, sin el id ni la fecha. */
  const seen = async (ctx: Ctx, who: { token: string }) =>
    (await ctx.feed(who)).items.map((n) => {
      const rest: Partial<typeof n> = { ...n };
      delete rest.id;
      delete rest.createdAt;
      return rest;
    });

  it("a new review tells the plan creator «Nueva reseña en <plan>», with the plan", async () => {
    const ctx = await setup();
    const event: ReviewCreated = {
      type: "comunidad.ReviewCreated",
      occurredAt: at(ctx),
      planId: PLAN,
      reviewId: "00000000-0000-7000-8000-0000000000b3",
      planAuthorProfileId: ctx.ana.profileId,
      planTitle: TITLE,
    };
    await ctx.events.publish(event);
    // Un plan de la app no tiene a quién avisar.
    const ofTheApp: ReviewCreated = { ...event, planAuthorProfileId: null };
    await ctx.events.publish(ofTheApp);
    expect(await seen(ctx, ctx.ana)).toEqual([
      {
        type: "review_created",
        tripId: null,
        planId: PLAN,
        tripName: TITLE,
        actorName: null,
        role: null,
        detail: null,
        read: false,
      },
    ]);
  });

  it("with salesAndReviews off, a new review is not told", async () => {
    const ctx = await setup();
    const off = await ctx.call("PATCH", "/v1/perfil/yo", ctx.ana.token, {
      preferences: { notifications: { salesAndReviews: false } },
    });
    expect(off.status).toBe(200);
    const event: ReviewCreated = {
      type: "comunidad.ReviewCreated",
      occurredAt: at(ctx),
      planId: PLAN,
      reviewId: "00000000-0000-7000-8000-0000000000b3",
      planAuthorProfileId: ctx.ana.profileId,
      planTitle: TITLE,
    };
    await ctx.events.publish(event);
    expect(await seen(ctx, ctx.ana)).toEqual([]);
  });

  it("approving, rejecting and the badge decisions tell the author, with the plan", async () => {
    const ctx = await setup();
    const base = { occurredAt: at(ctx), planId: PLAN, planTitle: TITLE };
    const author = { authorProfileId: ctx.ana.profileId };
    const approved: PlanApproved = { type: "planes.PlanApproved", ...base, ...author };
    const rejected: PlanRejected = { type: "planes.PlanRejected", ...base, ...author };
    const granted: BadgeGranted = { type: "planes.BadgeGranted", ...base, ...author };
    const denied: BadgeDenied = {
      type: "planes.BadgeDenied",
      ...base,
      ...author,
      reason: "Pocas fotos del viaje",
    };
    for (const e of [approved, rejected, granted, denied]) await ctx.events.publish(e);
    const bare: BadgeDenied = { ...denied, reason: null };
    await ctx.events.publish(bare);
    const ofPlan = { tripId: null, planId: PLAN, tripName: TITLE, actorName: null, role: null };
    const items = await seen(ctx, ctx.ana);
    expect(items).toHaveLength(5);
    expect(items).toEqual(
      expect.arrayContaining([
        { ...ofPlan, type: "plan_approved", detail: null, read: false },
        { ...ofPlan, type: "plan_rejected", detail: null, read: false },
        { ...ofPlan, type: "badge_granted", detail: null, read: false },
        {
          ...ofPlan,
          type: "badge_denied",
          detail: { ...none, text: "Pocas fotos del viaje" },
          read: false,
        },
        { ...ofPlan, type: "badge_denied", detail: none, read: false },
      ]),
    );
  });

  it("content moderated tells its author what was removed and why; a list has no plan", async () => {
    const ctx = await setup();
    const moderated = (over: Partial<ContentModerated>): ContentModerated => ({
      type: "comunidad.ContentModerated",
      occurredAt: at(ctx),
      authorProfileId: ctx.ana.profileId,
      targetType: "plan",
      planId: PLAN,
      title: TITLE,
      reason: "photos",
      ...over,
    });
    await ctx.events.publish(moderated({}));
    await ctx.events.publish(moderated({ targetType: "review", reason: "personal" }));
    await ctx.events.publish(moderated({ targetType: "badge", reason: "own" }));
    await ctx.events.publish(
      moderated({ targetType: "list", planId: null, title: "Japón", reason: "affiliate" }),
    );
    const items = await seen(ctx, ctx.ana);
    const common = { type: "content_moderated", tripId: null, actorName: null, role: null };
    expect(items).toHaveLength(4);
    expect(items).toEqual(
      expect.arrayContaining([
        {
          ...common,
          planId: PLAN,
          tripName: TITLE,
          read: false,
          detail: { ...none, text: "photos", kind: "plan" },
        },
        {
          ...common,
          planId: PLAN,
          tripName: TITLE,
          read: false,
          detail: { ...none, text: "personal", kind: "review" },
        },
        {
          ...common,
          planId: PLAN,
          tripName: TITLE,
          read: false,
          detail: { ...none, text: "own", kind: "badge" },
        },
        {
          ...common,
          planId: null,
          tripName: "Japón",
          read: false,
          detail: { ...none, text: "affiliate", kind: "list" },
        },
      ]),
    );
  });

  it("a resolved report tells each reporter once «Hemos revisado tu denuncia», and nothing reaches the author", async () => {
    const ctx = await setup();
    const resolved: ReportResolved = {
      type: "comunidad.ReportResolved",
      occurredAt: at(ctx),
      reporterProfileIds: [ctx.tom.profileId, ctx.lia.profileId, ctx.tom.profileId],
    };
    const moderated: ContentModerated = {
      type: "comunidad.ContentModerated",
      occurredAt: at(ctx),
      authorProfileId: ctx.ana.profileId,
      targetType: "plan",
      planId: PLAN,
      title: TITLE,
      reason: "photos",
    };
    await ctx.events.publish(moderated);
    await ctx.events.publish(resolved);
    for (const who of [ctx.tom, ctx.lia]) {
      expect(await seen(ctx, who)).toEqual([
        {
          type: "report_resolved",
          tripId: null,
          planId: null,
          tripName: "",
          actorName: null,
          role: null,
          detail: null,
          read: false,
        },
      ]);
    }
    const forAuthor = await ctx.notificationRepository.listReceivedBy(ctx.ana.profileId);
    expect(forAuthor.map((n) => n.type)).toEqual(["content_moderated"]);
    const text = JSON.stringify(forAuthor) + JSON.stringify(await ctx.feed(ctx.ana));
    expect(text).not.toContain(ctx.tom.profileId);
    expect(text).not.toContain(ctx.lia.profileId);
  });

  it("a stop notice tells the creator which stop of which plan and what changed", async () => {
    const ctx = await setup();
    const event: StopNoticeCreated = {
      type: "comunidad.StopNoticeCreated",
      occurredAt: at(ctx),
      planId: PLAN,
      stopId: STOP,
      planAuthorProfileId: ctx.ana.profileId,
      planTitle: TITLE,
      stopName: "Fushimi Inari",
      kind: "closed",
      text: "Cerrado por obras hasta marzo",
    };
    await ctx.events.publish(event);
    expect(await seen(ctx, ctx.ana)).toEqual([
      {
        type: "stop_notice",
        tripId: null,
        planId: PLAN,
        tripName: TITLE,
        actorName: null,
        role: null,
        detail: {
          ...none,
          text: "Fushimi Inari",
          kind: "closed",
          stopId: STOP,
          note: "Cerrado por obras hasta marzo",
        },
        read: false,
      },
    ]);
  });

  it("a review prompt asks «¿Qué tal fue <plan>?» with the plan and the trip", async () => {
    const ctx = await setup();
    const event: ReviewPromptDue = {
      type: "comunidad.ReviewPromptDue",
      occurredAt: at(ctx),
      profileId: ctx.tom.profileId,
      planId: PLAN,
      planTitle: TITLE,
      tripId: ctx.trip.id,
    };
    await ctx.events.publish(event);
    expect(await seen(ctx, ctx.tom)).toEqual([
      {
        type: "review_prompt",
        tripId: ctx.trip.id,
        planId: PLAN,
        tripName: TITLE,
        actorName: null,
        role: null,
        detail: null,
        read: false,
      },
    ]);
    expect(await seen(ctx, ctx.ana)).toEqual([]);
  });

  it("photos removed from a plan because their author deleted her account tell the plan creator how many", async () => {
    const ctx = await setup();
    const event: MediaRemovedAccountDeleted = {
      type: "planes.MediaRemovedAccountDeleted",
      occurredAt: at(ctx),
      planId: PLAN,
      planTitle: TITLE,
      authorProfileId: ctx.ana.profileId,
      removed: 3,
    };
    await ctx.events.publish(event);
    expect(await seen(ctx, ctx.ana)).toEqual([
      {
        type: "media_removed_account_deleted",
        tripId: null,
        planId: PLAN,
        tripName: TITLE,
        actorName: null,
        role: null,
        detail: { ...none, count: 3 },
        read: false,
      },
    ]);
    expect(await seen(ctx, ctx.tom)).toEqual([]);
  });
});

describe("notificaciones: grouping of plan changes", () => {
  // Una sesión nueva en cada cambio: el reloj avanza más de lo que dura el token.
  const rename = async (ctx: Awaited<ReturnType<typeof setup>>, name: string) => {
    const session = await ctx.auth.signIn("ana@example.test", PASSWORD);
    if (!session.ok) throw new Error("signIn falló");
    return await ctx.call("PATCH", ctx.base, session.value.accessToken, { name });
  };

  const planNotices = async (ctx: Awaited<ReturnType<typeof setup>>) =>
    (await ctx.notificationRepository.listReceivedBy(ctx.tom.profileId)).filter(
      (n) => n.type === "plan_changed",
    );

  it("three changes by the same author in 10 minutes give one notice per recipient", async () => {
    const ctx = await setup();
    await ctx.join(ctx.tom);
    for (const name of ["Japón 1", "Japón 2", "Japón 3"]) {
      expect((await rename(ctx, name)).status).toBe(200);
      ctx.clock.now += 3 * MINUTE;
    }
    expect(await planNotices(ctx)).toHaveLength(1);
    expect(
      (await ctx.notificationRepository.listReceivedBy(ctx.ana.profileId)).filter(
        (n) => n.type === "plan_changed",
      ),
    ).toHaveLength(0);
  });

  it("another change 31 minutes after the first gives a second notice", async () => {
    const ctx = await setup();
    await ctx.join(ctx.tom);
    await rename(ctx, "Japón 1");
    ctx.clock.now += 10 * MINUTE;
    await rename(ctx, "Japón 2");
    ctx.clock.now += 21 * MINUTE;
    await rename(ctx, "Japón 3");
    expect(await planNotices(ctx)).toHaveLength(2);
  });
});

describe("notificaciones: list and read", () => {
  it("pages 30 by 30, newest first; with 31 the second page has 1 and no cursor", async () => {
    const ctx = await setup();
    const items = Array.from({ length: NOTIFICATION_PAGE_SIZE + 1 }, (_, i) =>
      sample(ctx.tom.profileId, i + 1),
    );
    await ctx.notificationRepository.insertMany(items);
    const first = await ctx.feed(ctx.tom);
    expect(first.items).toHaveLength(NOTIFICATION_PAGE_SIZE);
    expect(first.items[0]?.id).toBe(items[30]?.id);
    expect(first.nextCursor).not.toBeNull();
    const second = await ctx.feed(ctx.tom, first.nextCursor ?? "");
    expect(second.items.map((n) => n.id)).toEqual([items[0]?.id]);
    expect(second.nextCursor).toBeNull();
  });

  it("rows with the same createdAt are told apart by id and none is skipped or repeated", async () => {
    const ctx = await setup();
    const same = new Date(ctx.clock.now);
    const items = Array.from({ length: 35 }, (_, i) =>
      sample(ctx.tom.profileId, i + 1, { createdAt: same }),
    );
    await ctx.notificationRepository.insertMany(items);
    const first = await ctx.feed(ctx.tom);
    const second = await ctx.feed(ctx.tom, first.nextCursor ?? "");
    const ids = [...first.items, ...second.items].map((n) => n.id);
    expect(new Set(ids).size).toBe(35);
  });

  it("a malformed cursor is a 400", async () => {
    const ctx = await setup();
    const iso = "2026-09-01T10:00:00.000Z";
    const tampered = [iso + "|" + "-".repeat(36), iso + "|" + "g".repeat(36)];
    for (const cursor of [
      "x",
      Buffer.from("nope|nope").toString("base64url"),
      ...tampered.map((t) => Buffer.from(t).toString("base64url")),
    ]) {
      const res = await ctx.call("GET", `/v1/notificaciones?cursor=${cursor}`, ctx.tom.token);
      expect(res.status).toBe(400);
    }
  });

  it("counts unread and marks all as read", async () => {
    const ctx = await setup();
    await ctx.notificationRepository.insertMany([
      sample(ctx.tom.profileId, 1),
      sample(ctx.tom.profileId, 2),
      sample(ctx.ana.profileId, 3),
    ]);
    const count = async (who: { token: string }) =>
      UnreadCountSchema.parse(
        await (await ctx.call("GET", "/v1/notificaciones/sin-leer", who.token)).json(),
      ).count;
    expect(await count(ctx.tom)).toBe(2);
    expect((await ctx.call("POST", "/v1/notificaciones/leidas", ctx.tom.token)).status).toBe(204);
    expect(await count(ctx.tom)).toBe(0);
    expect((await ctx.feed(ctx.tom)).items.every((n) => n.read)).toBe(true);
    // Lo de otra persona no se toca.
    expect(await count(ctx.ana)).toBe(1);
  });

  it("marking with upTo leaves the newer ones unread; a bad upTo is a 400", async () => {
    const ctx = await setup();
    await ctx.notificationRepository.insertMany([
      sample(ctx.tom.profileId, 1),
      sample(ctx.tom.profileId, 2),
      sample(ctx.tom.profileId, 3),
    ]);
    // Tom vio hasta el segundo (`createdAt` del más nuevo que tenía en pantalla).
    const upTo = sample(ctx.tom.profileId, 2).createdAt.toISOString();
    const res = await ctx.call("POST", `/v1/notificaciones/leidas?upTo=${upTo}`, ctx.tom.token);
    expect(res.status).toBe(204);
    const feed = (await ctx.feed(ctx.tom)).items;
    expect(feed.map((n) => n.read)).toEqual([false, true, true]);
    const bad = await ctx.call("POST", "/v1/notificaciones/leidas?upTo=ayer", ctx.tom.token);
    expect(bad.status).toBe(400);
  });

  it("a person never sees another's notices; no session is a 401", async () => {
    const ctx = await setup();
    await ctx.notificationRepository.insertMany([sample(ctx.ana.profileId, 1)]);
    expect((await ctx.feed(ctx.tom)).items).toHaveLength(0);
    expect((await ctx.call("GET", "/v1/notificaciones")).status).toBe(401);
    expect((await ctx.call("GET", "/v1/notificaciones/sin-leer")).status).toBe(401);
    expect((await ctx.call("POST", "/v1/notificaciones/leidas")).status).toBe(401);
  });
});

describe("notificaciones: account deletion, export and failures", () => {
  it("AccountDeleted removes what the person received and anonymizes what they caused", async () => {
    const ctx = await setup();
    await ctx.join(ctx.tom);
    await ctx.join(ctx.lia);
    // Tom recibió el aviso de que entró Lía; Ana recibió el de Tom y el de Lía.
    const event: AccountDeleted = {
      type: "identidad.AccountDeleted",
      occurredAt: new Date(ctx.clock.now),
      authId: "auth-tom",
      profileId: ctx.tom.profileId,
    };
    await ctx.events.publish(event);
    expect(await ctx.notificationRepository.listReceivedBy(ctx.tom.profileId)).toEqual([]);
    const seen = (await ctx.feed(ctx.ana)).items;
    expect(seen.map((n) => n.actorName).sort()).toEqual(["Antiguo miembro", "Lía"]);
    const stored = await ctx.notificationRepository.listReceivedBy(ctx.ana.profileId);
    expect(stored.some((n) => n.actorProfileId === ctx.tom.profileId)).toBe(false);
  });

  it("the export gets a notificaciones section with the received notices", async () => {
    const ctx = await setup();
    await ctx.join(ctx.tom);
    const res = await ctx.call("GET", "/v1/perfil/yo/datos", ctx.ana.token);
    expect(res.status).toBe(200);
    const data = await res.json<{ notificaciones: Array<Record<string, unknown>> }>();
    expect(data.notificaciones).toEqual([
      expect.objectContaining({ type: "member_joined", tripName: "Japón", actorName: "Tomás" }),
    ]);
    expect(data.notificaciones[0]).not.toHaveProperty("recipientProfileId");
  });

  it("a failure creating notices is logged without personal data and never rethrown", async () => {
    const ctx = await setup();
    ctx.notificationRepository.insertMany = () => Promise.reject(new Error("Ana cayó"));
    await ctx.join(ctx.tom);
    expect(ctx.logged.length).toBeGreaterThan(0);
    const text = JSON.stringify(ctx.logged);
    expect(text).not.toContain("Ana");
    expect(text).not.toContain(ctx.ana.profileId);
    // La operación que lo publicó sí se completó.
    expect((await ctx.call("GET", ctx.base, ctx.tom.token)).status).toBe(200);
  });
});
