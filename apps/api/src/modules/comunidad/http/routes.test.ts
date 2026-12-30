import { HiddenCreatorListSchema } from "@app/contracts";
import { describe, expect, it } from "vitest";
import { createApp } from "../../../app.js";
import { testConfig, testIdentidad } from "../../../test-support.js";
import { InMemorySettingsRepository } from "../../sistema/index.js";

const PASSWORD = "clave-segura-1";
const DOCS = ["terminos-uso@2026-12-19", "privacidad@2026-12-19", "mayoria-edad@2026-12-19"];
const PLAN = "01900000-0000-7000-8000-0000000000aa";
const REVIEW = "01900000-0000-7000-8000-0000000000bb";
const content = { stars: 5, tags: [], text: null, media: [] };

async function setup() {
  const identidad = testIdentidad();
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
  return { identidad, call, ana: await person("ana@example.test", "Ana"), person };
}

describe("comunidad routes", () => {
  it("writing needs a session; reading and photos do not, and an unknown plan is a 404", async () => {
    const { call, ana } = await setup();
    const reviews = `/v1/planes/${PLAN}/resenas`;
    expect((await call("POST", reviews, undefined, { ...content, tripId: PLAN })).status).toBe(401);
    expect((await call("PATCH", `/v1/resenas/${REVIEW}`, undefined, content)).status).toBe(401);
    expect((await call("DELETE", `/v1/resenas/${REVIEW}`)).status).toBe(401);
    expect((await call("POST", `${reviews}/fotos`)).status).toBe(401);
    expect((await call("GET", reviews)).status).toBe(404);
    expect((await call("GET", reviews, ana.token)).status).toBe(404);
    expect((await call("GET", `/v1/resenas/${REVIEW}/fotos/${PLAN}/main`)).status).toBe(404);
    expect((await call("PATCH", `/v1/resenas/${REVIEW}`, ana.token, content)).status).toBe(404);
    expect((await call("DELETE", `/v1/resenas/${REVIEW}`, ana.token)).status).toBe(404);
  });

  it("refuses 7 photos and a text of 1001 characters with a 400", async () => {
    const { call, ana } = await setup();
    const photo = { kind: "upload", mediaId: REVIEW };
    for (const body of [
      { ...content, media: Array.from({ length: 7 }, () => photo) },
      { ...content, text: "x".repeat(1001) },
    ]) {
      expect((await call("PATCH", `/v1/resenas/${REVIEW}`, ana.token, body)).status).toBe(400);
    }
  });

  it("editing has the same per-profile limit as creating: the 6th in a minute is a 429", async () => {
    const { call, ana } = await setup();
    const statuses: number[] = [];
    for (let i = 0; i < 6; i += 1) {
      statuses.push((await call("PATCH", `/v1/resenas/${REVIEW}`, ana.token, content)).status);
    }
    expect(statuses).toEqual([404, 404, 404, 404, 404, 429]);
  });

  it("hides and unhides creators with a session; hiding myself is a 400", async () => {
    const { call, ana, person } = await setup();
    const zoe = await person("zoe@example.test", "Zoe");
    expect((await call("GET", "/v1/creadores-ocultos")).status).toBe(401);
    expect((await call("PUT", `/v1/creadores-ocultos/${zoe.profileId}`, ana.token)).status).toBe(
      204,
    );
    expect((await call("PUT", `/v1/creadores-ocultos/${ana.profileId}`, ana.token)).status).toBe(
      400,
    );
    expect((await call("PUT", `/v1/creadores-ocultos/${PLAN}`, ana.token)).status).toBe(404);
    const list = HiddenCreatorListSchema.parse(
      await (await call("GET", "/v1/creadores-ocultos", ana.token)).json(),
    );
    expect(list.creators).toEqual([{ profileId: zoe.profileId, name: "Zoe" }]);
    expect((await call("DELETE", `/v1/creadores-ocultos/${zoe.profileId}`, ana.token)).status).toBe(
      204,
    );
    expect(
      HiddenCreatorListSchema.parse(
        await (await call("GET", "/v1/creadores-ocultos", ana.token)).json(),
      ).creators,
    ).toEqual([]);
  });
});
