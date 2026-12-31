import { MyPlanSchema, PlanListSchema, ReviewPlanSchema, ReviewQueueSchema } from "@app/contracts";
import { describe, expect, it } from "vitest";
import { createApp } from "../../../app.js";
import { testConfig, testIdentidad } from "../../../test-support.js";
import { InMemorySettingsRepository } from "../../sistema/index.js";
import { buildPlan, nextTestId } from "../testing/fixtures.js";

const PASSWORD = "clave-segura-1";
const DOCS = ["terminos-uso@2026-12-19", "privacidad@2026-12-19", "mayoria-edad@2026-12-19"];

function setup() {
  const identidad = testIdentidad();
  identidad.clock.now = Date.parse("2026-12-20T12:00:00Z");
  const app = createApp({
    config: testConfig(),
    settings: new InMemorySettingsRepository("0.1.0"),
    errorReporter: { capture() {} },
    logger: { info() {}, error() {} },
    ...identidad,
    now: () => identidad.clock.now,
  });
  const send = (
    path: string,
    token: string | undefined,
    method = "GET",
    body?: unknown,
  ): Promise<Response> =>
    Promise.resolve(
      app.request(path, {
        method,
        headers: {
          ...(token ? { authorization: `Bearer ${token}` } : {}),
          ...(body === undefined ? {} : { "content-type": "application/json" }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
  async function person(email: string, name: string) {
    await app.request("/v1/identidad/registro", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, email, password: PASSWORD, acceptedDocuments: DOCS }),
    });
    await app.request("/v1/identidad/verificar", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, code: identidad.auth.readCode(email) }),
    });
    const session = await identidad.auth.signIn(email, PASSWORD);
    if (!session.ok) throw new Error("signIn falló");
    const token = session.value.accessToken;
    const me = await (await send("/v1/perfil/yo", token)).json<{ id: string }>();
    return { token, profileId: me.id };
  }
  /** Un plan de `profile` con su versión 1 en revisión (que pide la insignia si se dice). */
  async function inReview(authorProfileId: string, badgeRequested = false) {
    const built = buildPlan({
      title: "Lisboa a mi aire",
      city: "Lisboa",
      authorKind: "profile",
      authorProfileId,
      status: "in_review",
      sourceTripId: nextTestId(),
    });
    await identidad.planRepository.insert(
      built.plan,
      built.versions.map((v) => (badgeRequested ? { ...v, badgeRequested } : v)),
    );
    return built.plan;
  }
  return { app, send, person, identidad, inReview };
}

describe("rutas de revisión", () => {
  it("un no revisor, y sin sesión, no ven nada: 404 y 401", async () => {
    const { send, person, inReview } = setup();
    const author = await person("autora@example.test", "Autora");
    const plan = await inReview(author.profileId);
    const base = `/v1/revision/planes`;
    for (const [method, path, body] of [
      ["GET", base, undefined],
      ["GET", `${base}/${plan.id}`, undefined],
      ["POST", `${base}/${plan.id}/aprobar`, undefined],
      ["POST", `${base}/${plan.id}/rechazar`, { reasons: [{ reason: "other" }], note: null }],
      ["POST", `${base}/${plan.id}/destacar`, { featured: true }],
    ] as const) {
      const res = await send(path, author.token, method, body);
      expect(res.status).toBe(404);
      expect((await res.json<{ error: { code: string } }>()).error.code).toBe("NOT_FOUND");
    }
    expect((await send(base, undefined)).status).toBe(401);
  });

  it("el revisor ve la cola, abre el plan, lo rechaza sin motivos (400), lo aprueba y avisa a la autora", async () => {
    const { send, person, identidad, inReview } = setup();
    const author = await person("autora@example.test", "Autora");
    const reviewer = await person("revisor@example.test", "Revisor");
    await identidad.planRepository.addReviewer(reviewer.profileId);
    const plan = await inReview(author.profileId);

    const queue = ReviewQueueSchema.parse(
      await (await send("/v1/revision/planes", reviewer.token)).json(),
    );
    expect(queue.plans.map((p) => p.id)).toEqual([plan.id]);
    const open = ReviewPlanSchema.parse(
      await (await send(`/v1/revision/planes/${plan.id}`, reviewer.token)).json(),
    );
    expect(open.selection).toEqual([]);

    const none = await send(`/v1/revision/planes/${plan.id}/rechazar`, reviewer.token, "POST", {
      reasons: [],
      note: null,
    });
    expect(none.status).toBe(400);

    const approved = await send(`/v1/revision/planes/${plan.id}/aprobar`, reviewer.token, "POST");
    expect(approved.status).toBe(200);
    expect(MyPlanSchema.parse(await approved.json()).status).toBe("published");
    const again = await send(`/v1/revision/planes/${plan.id}/aprobar`, reviewer.token, "POST");
    expect(again.status).toBe(409);

    const featured = await send(`/v1/revision/planes/${plan.id}/destacar`, reviewer.token, "POST", {
      featured: true,
    });
    expect(MyPlanSchema.parse(await featured.json()).featured).toBe(true);

    const notices = await (
      await send("/v1/notificaciones", author.token)
    ).json<{
      items: { type: string; tripName: string; tripId: string | null }[];
    }>();
    expect(notices.items).toEqual([
      expect.objectContaining({
        type: "plan_approved",
        tripName: "Lisboa a mi aire",
        tripId: null,
      }),
    ]);
  });

  it("con la insignia pedida: sin decidirla, 400; concedida, el plan y su tarjeta la llevan", async () => {
    const { send, person, identidad, inReview } = setup();
    const author = await person("autora@example.test", "Autora");
    const reviewer = await person("revisor@example.test", "Revisor");
    await identidad.planRepository.addReviewer(reviewer.profileId);
    const plan = await inReview(author.profileId, true);
    const open = ReviewPlanSchema.parse(
      await (await send(`/v1/revision/planes/${plan.id}`, reviewer.token)).json(),
    );
    // El viaje de origen ya no existe: sin pruebas.
    expect(open.badge).toEqual({ requested: true, current: false, evidence: null });
    const path = `/v1/revision/planes/${plan.id}/aprobar`;
    const bare = await send(path, reviewer.token, "POST");
    expect(bare.status).toBe(400);
    expect((await send(path, reviewer.token, "POST", {})).status).toBe(400);
    const wrong = await send(path, reviewer.token, "POST", { badge: { grant: "sí" } });
    expect(wrong.status).toBe(400);
    const approved = await send(path, reviewer.token, "POST", {
      badge: { grant: true, reason: null },
    });
    expect(approved.status).toBe(200);
    expect(MyPlanSchema.parse(await approved.json())).toMatchObject({
      status: "published",
      verified: true,
    });
    const cards = PlanListSchema.parse(
      await (await send("/v1/planes?verified=true", undefined)).json(),
    );
    expect(cards.plans.map((p) => [p.id, p.verified])).toEqual([[plan.id, true]]);
  });

  it("rechazar crea el aviso y el autor ve el rechazo en Mis planes", async () => {
    const { send, person, identidad, inReview } = setup();
    const author = await person("autora@example.test", "Autora");
    const reviewer = await person("revisor@example.test", "Revisor");
    await identidad.planRepository.addReviewer(reviewer.profileId);
    const plan = await inReview(author.profileId);
    const res = await send(`/v1/revision/planes/${plan.id}/rechazar`, reviewer.token, "POST", {
      reasons: [{ reason: "missing_prices" }],
      note: "Faltan precios",
    });
    expect(res.status).toBe(200);
    const mine = await (
      await send("/v1/mis-planes", author.token)
    ).json<{
      plans: { id: string; status: string; rejection: { note: string } | null }[];
    }>();
    expect(mine.plans[0]).toMatchObject({
      id: plan.id,
      status: "rejected",
      rejection: { note: "Faltan precios" },
    });
    const notices = await (
      await send("/v1/notificaciones", author.token)
    ).json<{
      items: { type: string }[];
    }>();
    expect(notices.items.map((n) => n.type)).toEqual(["plan_rejected"]);
  });
});
