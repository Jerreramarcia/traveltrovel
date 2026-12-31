import { PhotoSchema, PlanListSchema, PlanSchema, TripSchema } from "@app/contracts";
import { describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { testConfig, testIdentidad } from "./test-support.js";
import { buildPlan } from "./modules/planes/testing/fixtures.js";
import { reindexPlan } from "./modules/planes/index.js";
import { InMemorySettingsRepository } from "./modules/sistema/index.js";

const PASSWORD = "clave-segura-1";
const DOCS = ["terminos-uso@2026-12-19", "privacidad@2026-12-19", "mayoria-edad@2026-12-19"];
const JPEG_HEAD = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46, 0xff, 0xda, 0x00, 0x02];
const jpegOf = (size: number) => {
  const bytes = new Uint8Array(size);
  bytes.set(JPEG_HEAD);
  return bytes;
};
let ids = 0;
const newId = () => `01900000-0000-7000-8000-${String(++ids).padStart(12, "0")}`;

/** Zoe publica un plan de Kioto; Ana viajó con él (viaje que ya empezó); Leo no. */
async function setup() {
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
  const call = async (method: string, path: string, token?: string, body?: unknown) =>
    await app.request(path, {
      method,
      headers: {
        "cf-connecting-ip": "203.0.113.7",
        ...(body === undefined || body instanceof FormData
          ? {}
          : { "content-type": "application/json" }),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      ...(body === undefined
        ? {}
        : { body: body instanceof FormData ? body : JSON.stringify(body) }),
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
  await reindexPlan(
    { plans: identidad.planRepository, search: identidad.searchIndex },
    built.plan.id,
  );
  const app2 = buildPlan({ title: "Kioto de la app", city: "Kioto", country: "JP" });
  await identidad.planRepository.insert(app2.plan, app2.versions);
  await reindexPlan(
    { plans: identidad.planRepository, search: identidad.searchIndex },
    app2.plan.id,
  );
  const trip = TripSchema.parse(
    await (
      await call("POST", "/v1/viajes", ana.token, {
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
      })
    ).json(),
  );
  await identidad.planRepository.recordUse(built.plan.id, trip.id);
  return { identidad, call, ana, leo, zoe, planId: built.plan.id, appPlanId: app2.plan.id, trip };
}

const cards = async (res: Response) => PlanListSchema.parse(await res.json()).plans;

describe("planes y comunidad en la app", () => {
  it("el autor lleva su @usuario solo con «Perfil público» encendido; si no, su profileId", async () => {
    const { call, zoe, planId, appPlanId } = await setup();
    const before = PlanSchema.parse(await (await call("GET", `/v1/planes/${planId}`)).json());
    expect(before.author.profileLink).toEqual({ username: null, profileId: zoe.profileId });
    const patched = await call("PATCH", "/v1/perfil/yo", zoe.token, {
      username: "zoe_viaja",
      preferences: { privacy: { publicProfile: true } },
    });
    expect(patched.status).toBe(200);
    const after = PlanSchema.parse(await (await call("GET", `/v1/planes/${planId}`)).json());
    expect(after.author.profileLink).toEqual({ username: "zoe_viaja", profileId: zoe.profileId });
    const listed = await cards(await call("GET", "/v1/planes"));
    expect(listed.find((p) => p.id === appPlanId)?.author.profileLink).toBeNull();
    // Apagarlo vuelve a esconder el @usuario.
    await call("PATCH", "/v1/perfil/yo", zoe.token, {
      preferences: { privacy: { publicProfile: false } },
    });
    const off = PlanSchema.parse(await (await call("GET", `/v1/planes/${planId}`)).json());
    expect(off.author.profileLink?.username).toBeNull();
  });

  it("un creador oculto no sale en la lista de quien lo ocultó, y sí para otra persona", async () => {
    const { call, ana, leo, zoe, planId, appPlanId } = await setup();
    expect((await call("PUT", `/v1/creadores-ocultos/${zoe.profileId}`, leo.token)).status).toBe(
      204,
    );
    const forLeo = await cards(await call("GET", "/v1/planes", leo.token));
    expect(forLeo.map((p) => p.id)).toEqual([appPlanId]);
    const searched = await cards(await call("GET", "/v1/planes?q=kioto", leo.token));
    expect(searched.map((p) => p.id)).toEqual([appPlanId]);
    const forAna = await cards(await call("GET", "/v1/planes", ana.token));
    expect(forAna.map((p) => p.id).sort()).toEqual([planId, appPlanId].sort());
    expect((await cards(await call("GET", "/v1/planes"))).length).toBe(2);
  });

  it("una reseña cambia la nota de la tarjeta, que entra en «Mejor valorados» y en «4,5 o más»", async () => {
    const { call, ana, planId, trip } = await setup();
    const empty = (await cards(await call("GET", "/v1/planes"))).find((p) => p.id === planId);
    expect(empty?.rating).toEqual({ average: null, count: 0 });
    const created = await call("POST", `/v1/planes/${planId}/resenas`, ana.token, {
      tripId: trip.id,
      stars: 5,
      tags: [],
      text: null,
      media: [],
    });
    expect(created.status).toBe(201);
    const rated = (await cards(await call("GET", "/v1/planes"))).find((p) => p.id === planId);
    expect(rated?.rating).toEqual({ average: 5, count: 1 });
    const good = await cards(await call("GET", "/v1/planes?minRating=4.5&order=best_rated"));
    expect(good.map((p) => p.id)).toEqual([planId]);
    const detail = PlanSchema.parse(await (await call("GET", `/v1/planes/${planId}`)).json());
    expect(detail.rating).toEqual({ average: 5, count: 1 });
  });

  it("subir una foto con placedBy lo guarda, y la respuesta no lo lleva ni lleva coordenadas", async () => {
    const { call, ana, trip, identidad } = await setup();
    const form = new FormData();
    const id = newId();
    form.append("id", id);
    form.append("placedBy", "gps");
    form.append("width", "2048");
    form.append("height", "1536");
    form.append("image", new File([jpegOf(4096)], "foto.jpg", { type: "image/jpeg" }));
    form.append("thumb", new File([jpegOf(512)], "mini.jpg", { type: "image/jpeg" }));
    const res = await call("POST", `/v1/viajes/${trip.id}/fotos`, ana.token, form);
    expect(res.status).toBe(201);
    const body = await res.json<Record<string, unknown>>();
    expect(PhotoSchema.parse(body).id).toBe(id);
    expect(body).not.toHaveProperty("placedBy");
    expect(JSON.stringify(body)).not.toMatch(/"lat"|"lng"|gps/);
    expect((await identidad.photoRepository.find(id))?.placedBy).toBe("gps");

    const bad = new FormData();
    bad.append("id", newId());
    bad.append("placedBy", "wifi");
    bad.append("width", "2048");
    bad.append("height", "1536");
    bad.append("image", new File([jpegOf(4096)], "foto.jpg", { type: "image/jpeg" }));
    bad.append("thumb", new File([jpegOf(512)], "mini.jpg", { type: "image/jpeg" }));
    expect((await call("POST", `/v1/viajes/${trip.id}/fotos`, ana.token, bad)).status).toBe(400);
  });
});
