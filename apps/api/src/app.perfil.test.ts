import { CreatorPageSchema, PublicListSchema, SavedListSchema, TripSchema } from "@app/contracts";
import { describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { testConfig, testIdentidad } from "./test-support.js";
import { buildPlan, type PlanSpec } from "./modules/planes/testing/fixtures.js";
import { reindexPlan } from "./modules/planes/index.js";
import { InMemorySettingsRepository } from "./modules/sistema/index.js";

const PASSWORD = "clave-segura-1";
const DOCS = ["terminos-uso@2026-12-19", "privacidad@2026-12-19", "mayoria-edad@2026-12-19"];

/**
 * Zoe publica Lisboa (3 usos) y Oporto (2 usos), los dos en Portugal, y tiene uno retirado en Roma;
 * Ana viajó con Lisboa (el viaje ya empezó); Leo no tiene planes.
 */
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
  const leo = await person("leo@example.test", "Leo");
  const zoe = await person("zoe@example.test", "Zoe");
  const add = async (spec: Omit<PlanSpec, "authorKind" | "authorProfileId">) => {
    const built = buildPlan({ ...spec, authorKind: "profile", authorProfileId: zoe.profileId });
    await identidad.planRepository.insert(built.plan, built.versions);
    await reindexPlan(
      { plans: identidad.planRepository, search: identidad.searchIndex },
      built.plan.id,
    );
    return built.plan.id;
  };
  const lisboa = await add({ title: "Lisboa en 3 días", city: "Lisboa", country: "PT", uses: 3 });
  const oporto = await add({ title: "Oporto", city: "Oporto", country: "PT", uses: 2 });
  const roma = await add({
    title: "Roma",
    city: "Roma",
    country: "IT",
    uses: 7,
    status: "removed",
    publishedVersion: 1,
  });
  const trip = TripSchema.parse(
    await (
      await call("POST", "/v1/viajes", ana.token, {
        name: "Lisboa",
        destination: {
          name: "Lisboa",
          address: "Portugal",
          lat: 38.72,
          lng: -9.14,
          source: "search",
          ref: null,
        },
        startDate: "2026-12-20",
        endDate: "2026-12-23",
      })
    ).json(),
  );
  await identidad.planRepository.recordUse(lisboa, trip.id);
  const makePublic = (token: string, publicProfile: boolean, extra: object = {}) =>
    call("PATCH", "/v1/perfil/yo", token, {
      ...extra,
      preferences: { privacy: { publicProfile } },
    });
  return { call, ana, leo, zoe, lisboa, oporto, roma, trip, makePublic };
}

const page = async (res: Response) => {
  expect(res.status).toBe(200);
  return CreatorPageSchema.parse(await res.json());
};

describe("página del creador en la app", () => {
  it("sin «Perfil público» y con planes: por id, sin @usuario, ciudad, bio ni listas; por @usuario, 404", async () => {
    const { call, zoe, lisboa, oporto, makePublic } = await setup();
    await call("PATCH", "/v1/perfil/yo", zoe.token, {
      username: "zoe_viaja",
      bio: "Viajo despacio",
      city: "Sevilla",
    });
    const off = await page(await call("GET", `/v1/creadores/${zoe.profileId}`));
    expect(off).toMatchObject({
      profileId: zoe.profileId,
      name: "Zoe",
      initial: "Z",
      username: null,
      city: null,
      bio: null,
      // Lisboa (3 usos más el viaje de Ana) y Oporto (2): el retirado de Roma no cuenta ni en
      // planes, ni en viajeros, ni en sitios.
      counters: { plans: 2, travelers: 6 },
      places: { countries: 1, cities: 2 },
      rating: { average: null, count: 0 },
      verifiedTrips: null,
      lists: [],
      hiddenByMe: false,
    });
    expect(off.plans.map((p) => p.id).sort()).toEqual([lisboa, oporto].sort());
    expect(JSON.stringify(off)).not.toContain("example.test");
    expect((await call("GET", "/v1/perfil/zoe_viaja")).status).toBe(404);

    // Al encenderlo salen sus datos y su lista pública, por las dos rutas.
    expect((await makePublic(zoe.token, true)).status).toBe(200);
    const created = await call("POST", "/v1/guardados/listas", zoe.token, {
      name: "Portugal",
      visibility: "public",
      tripId: null,
    });
    expect(created.status).toBe(201);
    const list = SavedListSchema.parse(await created.json());
    await call("POST", `/v1/guardados/listas/${list.id}/elementos`, zoe.token, { planId: oporto });
    for (const path of [`/v1/creadores/${zoe.profileId}`, "/v1/perfil/zoe_viaja"]) {
      expect(await page(await call("GET", path))).toMatchObject({
        username: "zoe_viaja",
        city: "Sevilla",
        bio: "Viajo despacio",
        lists: [{ id: list.id, name: "Portugal", cover: null, itemCount: 1 }],
      });
    }
  });

  it("sin planes y sin «Perfil público», las dos rutas dan 404", async () => {
    const { call, leo } = await setup();
    expect((await call("GET", `/v1/creadores/${leo.profileId}`)).status).toBe(404);
    expect((await call("GET", "/v1/perfil/leo")).status).toBe(404);
    expect((await call("GET", "/v1/creadores/no-es-un-id")).status).toBe(400);
  });

  it("refleja la nota tras una reseña y dice a quien lo ocultó que lo ocultó", async () => {
    const { call, ana, leo, zoe, lisboa, trip } = await setup();
    const created = await call("POST", `/v1/planes/${lisboa}/resenas`, ana.token, {
      tripId: trip.id,
      stars: 4,
      tags: [],
      text: null,
      media: [],
    });
    expect(created.status).toBe(201);
    const rated = await page(await call("GET", `/v1/creadores/${zoe.profileId}`));
    expect(rated.rating).toEqual({ average: 4, count: 1 });
    expect(rated.plans.find((p) => p.id === lisboa)?.rating).toEqual({ average: 4, count: 1 });

    expect((await call("PUT", `/v1/creadores-ocultos/${zoe.profileId}`, leo.token)).status).toBe(
      204,
    );
    const forLeo = await page(await call("GET", `/v1/creadores/${zoe.profileId}`, leo.token));
    expect(forLeo.hiddenByMe).toBe(true);
    const forAna = await page(await call("GET", `/v1/creadores/${zoe.profileId}`, ana.token));
    expect(forAna.hiddenByMe).toBe(false);
  });
});

describe("listas públicas en la app", () => {
  it("sin sesión solo enseña el plan publicado, no el retirado; pasar a pública sin perfil público da 409", async () => {
    const { call, zoe, oporto, roma, makePublic } = await setup();
    const created = await call("POST", "/v1/guardados/listas", zoe.token, {
      name: "Viajes",
      visibility: "private",
      tripId: null,
    });
    const list = SavedListSchema.parse(await created.json());
    // Zoe ve su plan retirado (es suyo), así que puede tenerlo en la lista.
    for (const planId of [roma, oporto]) {
      const added = await call("POST", `/v1/guardados/listas/${list.id}/elementos`, zoe.token, {
        planId,
      });
      expect(added.status).toBe(201);
    }
    const body = { name: "Viajes", visibility: "public", tripId: null };
    const refused = await call("PUT", `/v1/guardados/listas/${list.id}`, zoe.token, body);
    expect(refused.status).toBe(409);
    expect((await refused.json<{ error: { code: string } }>()).error.code).toBe(
      "PROFILE_NOT_PUBLIC",
    );
    expect((await call("GET", `/v1/listas/${list.id}`)).status).toBe(404);

    await makePublic(zoe.token, true);
    expect((await call("PUT", `/v1/guardados/listas/${list.id}`, zoe.token, body)).status).toBe(
      200,
    );
    const res = await call("GET", `/v1/listas/${list.id}`);
    expect(res.status).toBe(200);
    const seen = PublicListSchema.parse(await res.json());
    expect(seen.items.map((i) => (i.type === "plan" ? i.plan.id : i.place.id))).toEqual([oporto]);
    expect(seen.owner.name).toBe("Zoe");
    expect(seen.owner.profileLink.profileId).toBe(zoe.profileId);
    expect(seen.owner.profileLink.username).not.toBeNull();
  });

  it("apagar el perfil público deja la lista en «Solo yo» y su enlace da 404", async () => {
    const { call, zoe, oporto, makePublic } = await setup();
    await makePublic(zoe.token, true);
    const list = SavedListSchema.parse(
      await (
        await call("POST", "/v1/guardados/listas", zoe.token, {
          name: "Portugal",
          visibility: "public",
          tripId: null,
        })
      ).json(),
    );
    await call("POST", `/v1/guardados/listas/${list.id}/elementos`, zoe.token, { planId: oporto });
    expect((await call("GET", `/v1/listas/${list.id}`)).status).toBe(200);
    expect((await makePublic(zoe.token, false)).status).toBe(200);
    expect((await call("GET", `/v1/listas/${list.id}`)).status).toBe(404);
    const mine = SavedListSchema.parse(
      await (await call("GET", `/v1/guardados/listas/${list.id}`, zoe.token)).json(),
    );
    expect(mine.visibility).toBe("private");
    expect(mine.items).toHaveLength(1);
    // Volver a encenderlo no la hace pública otra vez: lo decide su dueña.
    await makePublic(zoe.token, true);
    expect((await call("GET", `/v1/listas/${list.id}`)).status).toBe(404);
  });
});
