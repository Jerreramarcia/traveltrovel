import { TripSchema } from "@app/contracts";
import { describe, expect, it } from "vitest";
import { createApp } from "../../../app.js";
import { testConfig, testIdentidad } from "../../../test-support.js";
import { InMemorySettingsRepository } from "../../sistema/index.js";
import { ANONYMOUS_MEMBER_NAME } from "../../grupo/index.js";
import { buildPlan } from "../testing/fixtures.js";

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
  const call = (method: string, path: string, token?: string, body?: unknown) =>
    Promise.resolve(
      app.request(path, {
        method,
        headers: {
          "cf-connecting-ip": "203.0.113.7",
          ...(body === undefined ? {} : { "content-type": "application/json" }),
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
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
  return { call, person, identidad };
}

describe("borrar la cuenta de quien publicó planes", () => {
  it("borra sus planes, su búsqueda y su fila de revisor; las paradas copiadas en otros viajes se quedan", async () => {
    const { call, person, identidad } = setup();
    const author = await person("autora@example.test", "Autora");
    const bea = await person("bea@example.test", "Bea");
    await identidad.planRepository.addReviewer(author.profileId);
    const mine = buildPlan({
      title: "Lisboa de Autora",
      city: "Lisboa",
      authorKind: "profile",
      authorProfileId: author.profileId,
      sourceTripId: crypto.randomUUID(),
    });
    const others = buildPlan({ title: "Roma de otra", city: "Roma" });
    for (const p of [mine, others]) await identidad.planRepository.insert(p.plan, p.versions);
    const { reindexPlan } = await import("../application/reindex.js");
    const index = { plans: identidad.planRepository, search: identidad.searchIndex };
    await reindexPlan(index, mine.plan.id);
    await reindexPlan(index, others.plan.id);

    // Un fichero del plan, en filas y en R2.
    const mediaId = crypto.randomUUID();
    const key = `plans/${mine.plan.id}/1/${mediaId}`;
    await identidad.planMediaRepository.insertMany([
      {
        id: mediaId,
        planId: mine.plan.id,
        version: 1,
        stopId: null,
        kind: "photo",
        storageKey: key,
        thumbOrPosterKey: `${key}-thumb`,
        width: 10,
        height: 10,
        durationSeconds: null,
        size: 3,
        position: 0,
        sourceMediaId: null,
        blurredFrom: null,
        people: "none",
        createdAt: new Date("2026-12-20T10:00:00Z"),
      },
    ]);
    for (const k of [key, `${key}-thumb`]) {
      await identidad.fileStorage.put(k, new Uint8Array(3).buffer, {
        contentType: "image/jpeg",
        size: 3,
      });
    }
    expect(await identidad.planMediaRepository.listForPlan(mine.plan.id, 1)).toHaveLength(1);

    // Bea copia el plan de Autora a un viaje suyo.
    const trip = TripSchema.parse(
      await (
        await call("POST", "/v1/viajes", bea.token, {
          name: "Viaje de Bea",
          destination: {
            name: "Lisboa",
            address: null,
            lat: 38.7,
            lng: -9.1,
            source: "search",
            ref: null,
          },
          startDate: "2027-03-10",
          endDate: "2027-03-12",
        })
      ).json(),
    );
    expect(
      (
        await call("POST", `/v1/planes/${mine.plan.id}/usar`, bea.token, {
          trip: { tripId: trip.id },
          startDay: 1,
        })
      ).status,
    ).toBe(201);

    const exported = await (
      await call("GET", "/v1/perfil/yo/datos", author.token)
    ).json<{
      planes: { plans: { id: string; latestVersion: { title: string } }[] };
    }>();
    expect(exported.planes.plans.map((p) => [p.id, p.latestVersion.title])).toEqual([
      [mine.plan.id, "Lisboa de Autora"],
    ]);

    const res = await call("DELETE", "/v1/perfil/yo", author.token, { confirmation: "ELIMINAR" });
    expect(res.status).toBe(204);

    expect(await identidad.planRepository.findById(mine.plan.id)).toBeNull();
    expect(await identidad.planMediaRepository.listForPlan(mine.plan.id, 1)).toEqual([]);
    expect(
      identidad.fileStorage.keys().filter((k) => k.startsWith(`plans/${mine.plan.id}/`)),
    ).toEqual([]);
    expect(await identidad.planRepository.isReviewer(author.profileId)).toBe(false);
    expect((await call("GET", `/v1/planes/${mine.plan.id}`)).status).toBe(404);
    const found = await identidad.searchIndex.search({ q: "Lisboa", limit: 10 });
    expect(found.ids).not.toContain(mine.plan.id);
    expect(await identidad.planRepository.findById(others.plan.id)).not.toBeNull();

    const kept = TripSchema.parse(
      await (await call("GET", `/v1/viajes/${trip.id}`, bea.token)).json(),
    );
    expect(kept.stopCount).toBe(3 + 1 + 1);
    expect(kept.days[0]?.stops[0]?.sourcePlan?.planId).toBe(mine.plan.id);
    // El nombre de la autora no queda en el viaje de Bea.
    expect(kept.plan).toEqual({
      planId: mine.plan.id,
      title: "Lisboa de Autora",
      authorName: ANONYMOUS_MEMBER_NAME,
    });
  });
});
