import { InvitationSchema, TripSchema } from "@app/contracts";
import { describe, expect, it } from "vitest";
import { createApi } from "./app.js";
import { testConfig, testIdentidad } from "./test-support.js";
import { buildPlan } from "./modules/planes/testing/fixtures.js";
import { InMemorySettingsRepository } from "./modules/sistema/index.js";

const PASSWORD = "clave-segura-1";
const DOCS = ["terminos-uso@2026-12-19", "privacidad@2026-12-19", "mayoria-edad@2026-12-19"];
// Kioto: la zona del viaje sale de las coordenadas, Asia/Tokyo (UTC+9).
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

async function setup() {
  const identidad = testIdentidad();
  identidad.clock.now = Date.parse("2026-12-19T10:00:00Z");
  const { app, jobs } = createApi({
    config: testConfig(),
    settings: new InMemorySettingsRepository("0.1.0"),
    errorReporter: { capture() {} },
    logger: { info() {}, error() {} },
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
    const token = session.value.accessToken;
    const me = await (await call("GET", "/v1/perfil/yo", token)).json<{ id: string }>();
    return { token, profileId: me.id };
  }
  const ana = await person("ana@example.test", "Ana");
  const tom = await person("tom@example.test", "Tom");
  const leo = await person("leo@example.test", "Leo");
  const zoe = await person("zoe@example.test", "Zoe");
  const built = buildPlan({
    title: "Kioto en 3 días",
    city: "Kioto",
    country: "JP",
    authorKind: "profile",
    authorProfileId: zoe.profileId,
  });
  await identidad.planRepository.insert(built.plan, built.versions);
  const planId = built.plan.id;
  const trip = TripSchema.parse(await (await call("POST", "/v1/viajes", ana.token, TRIP)).json());
  expect(trip.timeZone).toBe("Asia/Tokyo");
  const base = `/v1/viajes/${trip.id}`;
  await identidad.planRepository.recordUse(planId, trip.id);
  const join = async (who: { token: string }, role: "traveler" | "viewer") => {
    const link = await call("PUT", `${base}/invitaciones/enlace`, ana.token, { role });
    const url = InvitationSchema.parse(await link.json()).url;
    const res = await call(
      "POST",
      `/v1/invitaciones/${url.slice(url.lastIndexOf("/") + 1)}/aceptar`,
      who.token,
    );
    expect(res.status).toBe(200);
  };
  await join(tom, "traveler");
  await join(leo, "viewer");
  const prompts = async (who: { profileId: string }) =>
    (await identidad.notificationRepository.listReceivedBy(who.profileId)).filter(
      (n) => n.type === "review_prompt",
    );
  return { identidad, jobs, ana, tom, leo, zoe, planId, trip, prompts };
}

describe("«¿Qué tal fue?» con el cron", () => {
  it("asks who traveled with the plan the day after the end in Tokyo, once, and never the viewer or the author", async () => {
    const { jobs, ana, tom, leo, zoe, planId, trip, prompts } = await setup();
    // 23:50 del 23 en Tokio: aún no.
    expect(await jobs.sendReviewPrompts(new Date("2026-12-23T14:50:00Z"))).toBe(0);
    // 00:10 del 24 en Tokio (en Madrid aún es el 23).
    expect(await jobs.sendReviewPrompts(new Date("2026-12-23T15:10:00Z"))).toBe(2);
    expect(await jobs.sendReviewPrompts(new Date("2026-12-23T16:10:00Z"))).toBe(0);
    for (const who of [ana, tom]) {
      expect(await prompts(who)).toEqual([
        expect.objectContaining({
          type: "review_prompt",
          tripId: trip.id,
          planId,
          tripName: "Kioto en 3 días",
          actorProfileId: null,
          readAt: null,
        }),
      ]);
    }
    expect(await prompts(leo)).toEqual([]);
    expect(await prompts(zoe)).toEqual([]);
  });

  it("a trip that ended 8 days ago is not asked about", async () => {
    const { jobs, ana, prompts } = await setup();
    // El 31 a las 12:00 en Tokio: el 23 fue hace 8 días.
    expect(await jobs.sendReviewPrompts(new Date("2026-12-31T03:00:00Z"))).toBe(0);
    expect(await prompts(ana)).toEqual([]);
  });
});
