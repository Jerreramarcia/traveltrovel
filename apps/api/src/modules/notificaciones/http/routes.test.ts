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
import type { AccountDeleted } from "../../identidad/index.js";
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
  tripName: "Japón",
  actorProfileId: null,
  actorName: "Ana",
  role: null,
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
