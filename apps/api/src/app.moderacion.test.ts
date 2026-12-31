import {
  ModerationQueueSchema,
  MyPlanListSchema,
  NotificationPageSchema,
  PlanListSchema,
  ReportSchema,
  ReviewSchema,
  SavedListSchema,
  StopNoticeSchema,
  TripSchema,
} from "@app/contracts";
import type { DomainEvent } from "@app/shared";
import { describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { testConfig, testIdentidad } from "./test-support.js";
import { reindexPlan } from "./modules/planes/index.js";
import { buildPlan } from "./modules/planes/testing/fixtures.js";
import { InMemorySettingsRepository } from "./modules/sistema/index.js";

const PASSWORD = "clave-segura-1";
const DOCS = ["terminos-uso@2026-12-19", "privacidad@2026-12-19", "mayoria-edad@2026-12-19"];
const TRIP = {
  name: "Kioto",
  destination: {
    name: "Kioto",
    address: "Japón",
    lat: 35.0116,
    lng: 135.7681,
    source: "search",
    ref: null,
  },
  startDate: "2026-12-20",
  endDate: "2026-12-23",
};

async function setup(options: { verified?: boolean } = {}) {
  const identidad = testIdentidad();
  // 12:00 UTC del 20 de diciembre: el viaje a Kioto ya ha empezado.
  identidad.clock.now = Date.parse("2026-12-20T12:00:00Z");
  const app = createApp({
    config: testConfig(),
    settings: new InMemorySettingsRepository("0.1.0"),
    errorReporter: { capture() {} },
    logger: { info() {}, error() {} },
    ...identidad,
    now: () => identidad.clock.now,
  });
  const events: DomainEvent[] = [];
  for (const type of [
    "comunidad.ContentModerated",
    "comunidad.ReportResolved",
    "comunidad.StopNoticeCreated",
  ]) {
    identidad.events.subscribe(type, (event) => {
      events.push(event);
      return Promise.resolve();
    });
  }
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
    const token = session.value.accessToken;
    const me = await (await call("GET", "/v1/perfil/yo", token)).json<{ id: string }>();
    return { token, profileId: me.id };
  }
  const ana = await person("ana@example.test", "Ana");
  const tom = await person("tom@example.test", "Tom");
  const zoe = await person("zoe@example.test", "Zoe");
  const rev = await person("rev@example.test", "Rev");
  await identidad.planRepository.addReviewer(rev.profileId);
  const built = buildPlan({
    title: "Kioto en 3 días",
    city: "Kioto",
    country: "JP",
    authorKind: "profile",
    authorProfileId: zoe.profileId,
    stopNames: ["Fushimi Inari", "Kinkaku-ji"],
    ...(options.verified ? { verified: true } : {}),
  });
  await identidad.planRepository.insert(built.plan, built.versions);
  await reindexPlan(
    { plans: identidad.planRepository, search: identidad.searchIndex },
    built.plan.id,
  );
  const planId = built.plan.id;
  const stopId = built.versions[0]?.itinerary[0]?.stops[0]?.id ?? "";
  const trip = TripSchema.parse(await (await call("POST", "/v1/viajes", ana.token, TRIP)).json());
  await identidad.planRepository.recordUse(planId, trip.id);
  return { identidad, call, events, ana, tom, zoe, rev, planId, stopId, trip };
}

const errorCode = async (res: Response) =>
  (await res.json<{ error: { code: string } }>()).error.code;

describe("denuncias y moderación en la app", () => {
  it("reporting needs a session, a reason of its type, and repeating returns the same one with 200", async () => {
    const { call, tom, planId } = await setup();
    const body = { targetType: "plan", targetId: planId, reason: "false_info", text: "Inventado" };
    expect((await call("POST", "/v1/denuncias", undefined, body)).status).toBe(401);
    const wrong = await call("POST", "/v1/denuncias", tom.token, {
      ...body,
      reason: "not_traveled",
    });
    expect(wrong.status).toBe(400);
    const photoWithoutPlan = await call("POST", "/v1/denuncias", tom.token, {
      targetType: "plan_media",
      targetId: planId,
      reason: "other",
    });
    expect(photoWithoutPlan.status).toBe(400);
    const first = await call("POST", "/v1/denuncias", tom.token, body);
    expect(first.status).toBe(201);
    const report = ReportSchema.parse(await first.json());
    const again = await call("POST", "/v1/denuncias", tom.token, body);
    expect(again.status).toBe(200);
    expect(ReportSchema.parse(await again.json()).id).toBe(report.id);
    // El límite por minuto (5) cuenta también las repetidas.
    for (let i = 0; i < 3; i++) await call("POST", "/v1/denuncias", tom.token, body);
    const limited = await call("POST", "/v1/denuncias", tom.token, body);
    expect(limited.status).toBe(429);
  });

  it("the queue is only for reviewers and never carries who reported", async () => {
    const { call, ana, tom, zoe, rev, planId, trip } = await setup();
    const created = await call("POST", `/v1/planes/${planId}/resenas`, ana.token, {
      tripId: trip.id,
      stars: 1,
      tags: [],
      text: "No vayáis",
      media: [],
    });
    const review = ReviewSchema.parse(await created.json());
    for (const who of [tom, zoe]) {
      const res = await call("POST", "/v1/denuncias", who.token, {
        targetType: "review",
        targetId: review.id,
        reason: "offensive",
      });
      expect(res.status).toBe(201);
    }
    expect((await call("GET", "/v1/revision/denuncias")).status).toBe(401);
    expect((await call("GET", "/v1/revision/denuncias", zoe.token)).status).toBe(404);
    expect(
      (
        await call("POST", `/v1/revision/denuncias/review:${review.id}`, zoe.token, {
          action: "dismiss",
        })
      ).status,
    ).toBe(404);
    const res = await call("GET", "/v1/revision/denuncias", rev.token);
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).not.toContain(tom.profileId);
    expect(text).not.toContain(zoe.profileId);
    const queue = ModerationQueueSchema.parse(JSON.parse(text));
    expect(queue.items).toEqual([
      expect.objectContaining({
        targetKey: `review:${review.id}`,
        planId,
        preview: "No vayáis",
        count: 2,
        reasons: [{ reason: "offensive", count: 2 }],
      }),
    ]);
    // Ocultar sin norma: 400; con ella, la reseña deja de verse y la nota se recalcula.
    const key = `/v1/revision/denuncias/review:${review.id}`;
    expect((await call("POST", key, rev.token, { action: "hide" })).status).toBe(400);
    expect(
      (await call("POST", key, rev.token, { action: "hide", reason: "personal" })).status,
    ).toBe(204);
    const list = await (
      await call("GET", `/v1/planes/${planId}/resenas`)
    ).json<{
      summary: { count: number };
      reviews: unknown[];
    }>();
    expect(list.summary.count).toBe(0);
    expect(list.reviews).toEqual([]);
    expect((await call("POST", key, rev.token, { action: "dismiss" })).status).toBe(404);
  });

  it("hiding a plan from the queue removes it from /v1/planes, tells its author and «Mostrar» is a 409", async () => {
    const { call, events, tom, zoe, rev, planId } = await setup();
    expect(
      PlanListSchema.parse(await (await call("GET", "/v1/planes")).json()).plans.map((p) => p.id),
    ).toContain(planId);
    await call("POST", "/v1/denuncias", tom.token, {
      targetType: "plan",
      targetId: planId,
      reason: "not_own_photos",
    });
    const res = await call("POST", `/v1/revision/denuncias/plan:${planId}`, rev.token, {
      action: "hide",
      reason: "photos",
    });
    expect(res.status).toBe(204);
    expect(
      PlanListSchema.parse(await (await call("GET", "/v1/planes")).json()).plans.map((p) => p.id),
    ).not.toContain(planId);
    const shown = await call("POST", `/v1/mis-planes/${planId}/mostrar`, zoe.token);
    expect(shown.status).toBe(409);
    const mine = MyPlanListSchema.parse(
      await (await call("GET", "/v1/mis-planes", zoe.token)).json(),
    );
    expect(mine.plans.find((p) => p.id === planId)).toMatchObject({
      status: "removed",
      removal: { reason: "photos" },
    });
    expect(events).toEqual([
      expect.objectContaining({
        type: "comunidad.ContentModerated",
        authorProfileId: zoe.profileId,
        targetType: "plan",
        title: "Kioto en 3 días",
        reason: "photos",
      }),
      expect.objectContaining({
        type: "comunidad.ReportResolved",
        reporterProfileIds: [tom.profileId],
      }),
    ]);
    // Lo que ve el autor no lleva a quien denunció.
    expect(JSON.stringify(mine)).not.toContain(tom.profileId);
    expect(JSON.stringify(events[0])).not.toContain(tom.profileId);
  });

  it("a list hidden from the queue goes private and cannot be made public again", async () => {
    const { call, tom, ana, rev } = await setup();
    await call("PATCH", "/v1/perfil/yo", tom.token, {
      preferences: { privacy: { publicProfile: true } },
    });
    const created = await call("POST", "/v1/guardados/listas", tom.token, {
      name: "Japón",
      visibility: "public",
      tripId: null,
    });
    expect(created.status).toBe(201);
    const list = SavedListSchema.parse(await created.json());
    await call("POST", "/v1/denuncias", ana.token, {
      targetType: "list",
      targetId: list.id,
      reason: "offensive",
    });
    const res = await call("POST", `/v1/revision/denuncias/list:${list.id}`, rev.token, {
      action: "hide",
      reason: "personal",
    });
    expect(res.status).toBe(204);
    expect((await call("GET", `/v1/listas/${list.id}`)).status).toBe(404);
    const again = await call("PUT", `/v1/guardados/listas/${list.id}`, tom.token, {
      name: "Japón",
      visibility: "public",
      tripId: null,
    });
    expect(again.status).toBe(409);
  });

  it("revoke_badge on a review is a 400", async () => {
    const { call, ana, tom, rev, planId, trip } = await setup();
    const review = ReviewSchema.parse(
      await (
        await call("POST", `/v1/planes/${planId}/resenas`, ana.token, {
          tripId: trip.id,
          stars: 3,
          tags: [],
          text: null,
          media: [],
        })
      ).json(),
    );
    await call("POST", "/v1/denuncias", tom.token, {
      targetType: "review",
      targetId: review.id,
      reason: "spam",
    });
    const res = await call("POST", `/v1/revision/denuncias/review:${review.id}`, rev.token, {
      action: "revoke_badge",
    });
    expect(res.status).toBe(400);
  });

  it("revoke_badge needs a rule; with it the creator is told and each reporter is told once, never who", async () => {
    const { call, ana, tom, zoe, rev, planId } = await setup({ verified: true });
    for (const who of [ana, tom]) {
      await call("POST", "/v1/denuncias", who.token, {
        targetType: "plan",
        targetId: planId,
        reason: "not_own_photos",
      });
    }
    const key = `/v1/revision/denuncias/plan:${planId}`;
    expect((await call("POST", key, rev.token, { action: "revoke_badge" })).status).toBe(400);
    const res = await call("POST", key, rev.token, { action: "revoke_badge", reason: "photos" });
    expect(res.status).toBe(204);
    const feed = async (who: { token: string }) => {
      const raw = await (await call("GET", "/v1/notificaciones", who.token)).text();
      return { raw, page: NotificationPageSchema.parse(JSON.parse(raw)) };
    };
    const forZoe = await feed(zoe);
    expect(forZoe.page.items).toEqual([
      expect.objectContaining({
        type: "content_moderated",
        planId,
        tripName: "Kioto en 3 días",
        detail: expect.objectContaining({ kind: "badge", text: "photos" }) as unknown,
      }),
    ]);
    expect(forZoe.raw).not.toContain(ana.profileId);
    expect(forZoe.raw).not.toContain(tom.profileId);
    for (const who of [ana, tom]) {
      const mine = (await feed(who)).page.items.filter((n) => n.type === "report_resolved");
      expect(mine).toHaveLength(1);
      expect(mine[0]).toMatchObject({ planId: null, tripName: "", detail: null });
    }
  });

  it("only someone who used the plan sends a stop notice, and the creator is told", async () => {
    const { call, events, ana, tom, zoe, planId, stopId } = await setup();
    const path = `/v1/planes/${planId}/paradas/${stopId}/aviso`;
    expect((await call("POST", path, undefined, { kind: "hours" })).status).toBe(401);
    const stranger = await call("POST", path, tom.token, { kind: "hours" });
    expect(stranger.status).toBe(403);
    expect(await errorCode(stranger)).toBe("FORBIDDEN");
    expect((await call("POST", path, zoe.token, { kind: "hours" })).status).toBe(403);
    expect((await call("POST", path, ana.token, { kind: "moved" })).status).toBe(400);
    const res = await call("POST", path, ana.token, { kind: "closed", text: "Cerrado por obras" });
    expect(res.status).toBe(201);
    expect(StopNoticeSchema.parse(await res.json())).toMatchObject({
      planId,
      stopId,
      kind: "closed",
      text: "Cerrado por obras",
    });
    expect(events).toEqual([
      expect.objectContaining({
        type: "comunidad.StopNoticeCreated",
        planId,
        stopId,
        planAuthorProfileId: zoe.profileId,
        planTitle: "Kioto en 3 días",
        stopName: "Fushimi Inari",
        kind: "closed",
        text: "Cerrado por obras",
      }),
    ]);
    const unknownStop = `/v1/planes/${planId}/paradas/${planId}/aviso`;
    expect((await call("POST", unknownStop, ana.token, { kind: "closed" })).status).toBe(404);
  });
});
