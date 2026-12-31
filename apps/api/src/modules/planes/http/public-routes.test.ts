import { PlanListSchema, PlanSchema } from "@app/contracts";
import { describe, expect, it } from "vitest";
import { createApp } from "../../../app.js";
import { testConfig, testIdentidad } from "../../../test-support.js";
import type { PlanMedia } from "../../medios/index.js";
import { InMemorySettingsRepository } from "../../sistema/index.js";
import { APP_AUTHOR_NAME } from "../application/ports.js";
import { reindexPlan } from "../application/reindex.js";
import { FakeSavedPlans } from "../testing/fakes.js";
import {
  buildDraft,
  buildPlan,
  nextTestId,
  nextVersion,
  type PlanSpec,
} from "../testing/fixtures.js";

const PASSWORD = "clave-segura-1";
const DOCS = ["terminos-uso@2026-12-19", "privacidad@2026-12-19", "mayoria-edad@2026-12-19"];

function setup() {
  const identidad = testIdentidad();
  identidad.clock.now = Date.parse("2026-12-20T12:00:00Z");
  const saved = new FakeSavedPlans();
  const app = createApp({
    config: testConfig(),
    settings: new InMemorySettingsRepository("0.1.0"),
    errorReporter: { capture() {} },
    logger: { info() {}, error() {} },
    ...identidad,
    savedPlans: saved,
    now: () => identidad.clock.now,
  });

  const call = async (
    path: string,
    opts: { token?: string; ip?: string; headers?: Record<string, string>; method?: string } = {},
  ) =>
    await app.request(path, {
      method: opts.method ?? "GET",
      headers: {
        "cf-connecting-ip": opts.ip ?? "203.0.113.7",
        ...opts.headers,
        ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
      },
    });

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
    const me = await (await call("/v1/perfil/yo", { token })).json<{ id: string }>();
    return { token, profileId: me.id };
  }

  /** Guarda el plan (con la versión 2 si se pide) y lo indexa como la aprobación. */
  async function add(spec: PlanSpec, opts: { nextVersionTitle?: string } = {}) {
    const built = buildPlan(spec);
    const versions = [...built.versions];
    if (opts.nextVersionTitle) {
      versions.push(
        nextVersion(built.versions[0] as (typeof versions)[0], { title: opts.nextVersionTitle }),
      );
    }
    await identidad.planRepository.insert(
      { ...built.plan, currentVersion: versions.length },
      versions,
    );
    await reindexPlan(
      { plans: identidad.planRepository, search: identidad.searchIndex },
      built.plan.id,
    );
    return built.plan;
  }

  /** Un medio del plan con sus bytes en el almacén. */
  async function addMedia(
    planId: string,
    version: number,
    overrides: Partial<PlanMedia> = {},
    bytes = new Uint8Array(100).map((_, i) => i),
  ) {
    const id = overrides.id ?? nextTestId();
    const kind = overrides.kind ?? "photo";
    const base = `plans/${planId}/${String(version)}/${id}`;
    const row: PlanMedia = {
      id,
      planId,
      version,
      stopId: null,
      kind,
      storageKey: base,
      thumbOrPosterKey: `${base}${kind === "video" ? "-poster" : "-thumb"}`,
      width: 1600,
      height: 1200,
      durationSeconds: kind === "video" ? 12 : null,
      size: bytes.byteLength,
      position: 0,
      sourceMediaId: null,
      blurredFrom: null,
      people: "none",
      createdAt: new Date("2026-12-20T10:00:00Z"),
      ...overrides,
    };
    await identidad.planMediaRepository.insertMany([row]);
    // Elegido en la selección de su versión, como al enviarla: lo que no se elige no se enseña.
    const draft =
      (await identidad.planRepository.getDraft(planId, version)) ??
      buildDraft(planId, { version, selection: [] });
    await identidad.planRepository.saveDraft({
      ...draft,
      selection: [
        ...draft.selection,
        {
          stopId: row.stopId ?? nextTestId(),
          source: { kind: "plan", mediaId: id },
          position: row.position,
          people: row.people,
        },
      ],
    });
    const contentType = kind === "video" ? "video/mp4" : "image/jpeg";
    await identidad.fileStorage.put(row.storageKey, bytes.buffer, {
      contentType,
      size: bytes.byteLength,
    });
    await identidad.fileStorage.put(row.thumbOrPosterKey, new Uint8Array(10).fill(9).buffer, {
      contentType: "image/jpeg",
      size: 10,
    });
    return row;
  }

  return { app, call, person, add, addMedia, saved, identidad };
}

const errorCode = async (res: Response) =>
  (await res.json<{ error: { code: string } }>()).error.code;

describe("GET /v1/planes y /v1/planes/{planId}", () => {
  it("se leen sin sesión, y la respuesta cumple el contrato y no lleva sources", async () => {
    const { call, add } = setup();
    const plan = await add({ title: "Lisboa en 3 días", city: "Lisboa", withExcursion: true });

    const list = await call("/v1/planes");
    expect(list.status).toBe(200);
    const body = PlanListSchema.parse(await list.json());
    expect(body.plans.map((p) => p.id)).toEqual([plan.id]);
    expect(body.plans[0]?.author).toEqual({
      kind: "app",
      name: APP_AUTHOR_NAME,
      profileLink: null,
    });

    const detail = await call(`/v1/planes/${plan.id}`);
    expect(detail.status).toBe(200);
    const text = await detail.text();
    expect(text).not.toContain("sources");
    const view = PlanSchema.parse(JSON.parse(text));
    expect(view.itinerary[0]?.stops).toHaveLength(3);
  });

  it("busca y filtra con los parámetros de la query", async () => {
    const { call, add } = setup();
    await add({ title: "Lisboa en 3 días", city: "Lisboa", days: 3, categories: ["cultura"] });
    await add({
      title: "Kioto en 4 días",
      city: "Kioto",
      country: "JP",
      days: 4,
      categories: ["gastronomia"],
      featured: true,
    });
    const cities = async (query: string) =>
      PlanListSchema.parse(await (await call(`/v1/planes?${query}`)).json()).plans.map(
        (p) => p.city,
      );
    expect(await cities("q=LISBÓA")).toEqual(["Lisboa"]);
    expect(await cities("q=kyoto")).toEqual(["Kioto"]);
    expect(await cities("duracion=4%2B")).toEqual(["Kioto"]);
    expect(await cities("duracion=3")).toEqual(["Lisboa"]);
    expect(await cities("categoria=gastronomia")).toEqual(["Kioto"]);
    expect(await cities("destacados=true")).toEqual(["Kioto"]);
    expect((await cities("destacados=false")).sort()).toEqual(["Kioto", "Lisboa"]);
    expect((await call("/v1/planes?duracion=9")).status).toBe(400);
    expect((await call("/v1/planes?limit=500")).status).toBe(400);
  });

  // Foco de revisión 1.
  it.each(["draft", "in_review", "rejected"] as const)(
    "un plan %s da 404 NOT_FOUND sin sesión y con otra cuenta; un id adivinado, también",
    async (status) => {
      const { call, add, person } = setup();
      const other = await person("otra@example.test", "Otra");
      const plan = await add({
        title: "Sin aprobar",
        city: "Lisboa",
        status,
        authorKind: "profile",
        authorProfileId: other.profileId,
      });
      const stranger = await person("ajena@example.test", "Ajena");
      for (const token of [undefined, stranger.token]) {
        const res = await call(`/v1/planes/${plan.id}`, token ? { token } : {});
        expect(res.status).toBe(404);
        expect(await errorCode(res)).toBe("NOT_FOUND");
      }
      expect((await call(`/v1/planes/${nextTestId()}`)).status).toBe(404);
      expect((await call("/v1/planes/no-es-un-uuid")).status).toBe(400);
      const list = PlanListSchema.parse(await (await call("/v1/planes")).json());
      expect(list.plans).toEqual([]);
    },
  );

  it("con la versión 2 en curso se sigue viendo la 1 publicada", async () => {
    const { call, add } = setup();
    const plan = await add({ title: "Versión uno", city: "Lisboa" }, { nextVersionTitle: "Dos" });
    const view = PlanSchema.parse(await (await call(`/v1/planes/${plan.id}`)).json());
    expect(view).toMatchObject({ title: "Versión uno", version: 1 });
  });

  it("un plan oculto: 404 a un desconocido; su autor y quien lo guardó lo ven con hiddenByAuthor", async () => {
    const { call, add, person, saved } = setup();
    const author = await person("autora@example.test", "Autora");
    const fan = await person("fan@example.test", "Fan");
    const stranger = await person("otra@example.test", "Otra");
    const plan = await add({
      title: "Retirado",
      city: "Lisboa",
      status: "hidden",
      authorKind: "profile",
      authorProfileId: author.profileId,
    });
    saved.save(fan.profileId, plan.id);
    expect((await call(`/v1/planes/${plan.id}`)).status).toBe(404);
    expect((await call(`/v1/planes/${plan.id}`, { token: stranger.token })).status).toBe(404);
    const asAuthor = PlanSchema.parse(
      await (await call(`/v1/planes/${plan.id}`, { token: author.token })).json(),
    );
    expect(asAuthor).toMatchObject({
      hiddenByAuthor: true,
      author: { kind: "profile", name: "Autora" },
    });
    const asFan = PlanSchema.parse(
      await (await call(`/v1/planes/${plan.id}`, { token: fan.token })).json(),
    );
    expect(asFan).toMatchObject({ hiddenByAuthor: true, saved: true });
    // Un plan oculto no sale en la lista, ni para quien lo guardó.
    const list = PlanListSchema.parse(
      await (await call("/v1/planes", { token: fan.token })).json(),
    );
    expect(list.plans).toEqual([]);
  });

  it("un token que no vale se trata como sin sesión", async () => {
    const { call, add } = setup();
    const plan = await add({ title: "Lisboa", city: "Lisboa" });
    expect((await call(`/v1/planes/${plan.id}`, { token: "basura" })).status).toBe(200);
  });

  it("la 31.ª petición en 60 s desde la misma IP da 429 con Retry-After; otra IP sigue", async () => {
    const { call, add, identidad } = setup();
    const plan = await add({ title: "Lisboa", city: "Lisboa" });
    for (let i = 0; i < 30; i++) {
      const path = i % 2 === 0 ? "/v1/planes" : `/v1/planes/${plan.id}`;
      expect((await call(path)).status).toBe(200);
    }
    const limited = await call("/v1/planes");
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBe("60");
    expect(await errorCode(limited)).toBe("RATE_LIMITED");
    expect((await call("/v1/planes", { ip: "198.51.100.9" })).status).toBe(200);
    // Pasada la ventana, vuelve.
    identidad.clock.now += 61_000;
    expect((await call("/v1/planes")).status).toBe(200);
  });

  it("con sesión, la búsqueda y la ficha limitan por perfil: dos personas tras la misma IP no se quitan el cupo", async () => {
    const { call, add, person } = setup();
    const plan = await add({ title: "Lisboa", city: "Lisboa" });
    const ana = await person("ana@example.test", "Ana");
    const bea = await person("bea@example.test", "Bea");
    for (let i = 0; i < 30; i++) {
      const path = i % 2 === 0 ? "/v1/planes?q=lisboa" : `/v1/planes/${plan.id}`;
      expect((await call(path, { token: ana.token })).status).toBe(200);
    }
    const limited = await call("/v1/planes?q=lisboa", { token: ana.token });
    expect(limited.status).toBe(429);
    expect(await errorCode(limited)).toBe("RATE_LIMITED");
    // Misma IP: Bea y quien entra sin sesión siguen.
    expect((await call("/v1/planes?q=lisboa", { token: bea.token })).status).toBe(200);
    expect((await call("/v1/planes?q=lisboa")).status).toBe(200);
    // Y Ana, desde otra IP, sigue sin cupo: va por perfil.
    expect((await call("/v1/planes", { token: ana.token, ip: "198.51.100.9" })).status).toBe(429);
  });
});

describe("GET /v1/planes/{planId}/medios/{mediaId}/{variant}", () => {
  it("sirve sin sesión la foto y la miniatura de un plan publicado, con caché pública de un año", async () => {
    const { call, add, addMedia } = setup();
    const plan = await add({ title: "Lisboa", city: "Lisboa" });
    const photo = await addMedia(plan.id, 1);
    for (const [variant, size] of [
      ["imagen", 100],
      ["miniatura", 10],
    ] as const) {
      const res = await call(`/v1/planes/${plan.id}/medios/${photo.id}/${variant}`);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("image/jpeg");
      expect(res.headers.get("content-length")).toBe(String(size));
      expect(res.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
      expect((await res.arrayBuffer()).byteLength).toBe(size);
    }
  });

  it("sirve el vídeo por rangos (206) y su portada", async () => {
    const { call, add, addMedia } = setup();
    const plan = await add({ title: "Lisboa", city: "Lisboa" });
    const video = await addMedia(plan.id, 1, { kind: "video" });
    const url = `/v1/planes/${plan.id}/medios/${video.id}`;

    const whole = await call(`${url}/video`);
    expect(whole.status).toBe(200);
    expect(whole.headers.get("accept-ranges")).toBe("bytes");
    expect(whole.headers.get("content-type")).toBe("video/mp4");
    expect((await whole.arrayBuffer()).byteLength).toBe(100);

    const part = await call(`${url}/video`, { headers: { range: "bytes=10-19" } });
    expect(part.status).toBe(206);
    expect(part.headers.get("content-range")).toBe("bytes 10-19/100");
    expect(part.headers.get("content-length")).toBe("10");
    expect(part.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect([...new Uint8Array(await part.arrayBuffer())]).toEqual([
      10, 11, 12, 13, 14, 15, 16, 17, 18, 19,
    ]);

    const suffix = await call(`${url}/video`, { headers: { range: "bytes=-5" } });
    expect(suffix.status).toBe(206);
    expect(suffix.headers.get("content-range")).toBe("bytes 95-99/100");

    const beyond = await call(`${url}/video`, { headers: { range: "bytes=500-600" } });
    expect(beyond.status).toBe(416);
    expect(beyond.headers.get("content-range")).toBe("bytes */100");

    const poster = await call(`${url}/portada`);
    expect(poster.status).toBe(200);
    expect(poster.headers.get("content-type")).toBe("image/jpeg");
  });

  it("da 404 a los medios de una versión sin aprobar salvo a su autor y a los revisores", async () => {
    const { call, add, addMedia, person, identidad } = setup();
    const author = await person("autora@example.test", "Autora");
    const stranger = await person("otra@example.test", "Otra");
    const reviewer = await person("revisor@example.test", "Revisor");
    await identidad.planRepository.addReviewer(reviewer.profileId);
    const published = await add(
      {
        title: "Con versión 2",
        city: "Lisboa",
        authorKind: "profile",
        authorProfileId: author.profileId,
      },
      { nextVersionTitle: "Dos" },
    );
    const inV2 = await addMedia(published.id, 2);
    const draft = await add({
      title: "Borrador",
      city: "Roma",
      status: "draft",
      authorKind: "profile",
      authorProfileId: author.profileId,
    });
    const inDraft = await addMedia(draft.id, 1);
    for (const [planId, mediaId, token] of [
      [published.id, inV2.id, undefined],
      [published.id, inV2.id, stranger.token],
      [draft.id, inDraft.id, undefined],
      [draft.id, inDraft.id, stranger.token],
    ] as const) {
      const res = await call(
        `/v1/planes/${planId}/medios/${mediaId}/imagen`,
        token ? { token } : {},
      );
      expect(res.status).toBe(404);
      expect(await errorCode(res)).toBe("NOT_FOUND");
    }
    // Su autor y las cuentas revisoras sí los ven, sin caché compartida.
    for (const [planId, mediaId, token] of [
      [published.id, inV2.id, author.token],
      [draft.id, inDraft.id, reviewer.token],
    ] as const) {
      const res = await call(`/v1/planes/${planId}/medios/${mediaId}/imagen`, { token });
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toContain("private");
    }
  });

  it("da 404 al pedir con una variante que no es del tipo del medio", async () => {
    const { call, add, addMedia } = setup();
    const plan = await add({ title: "Lisboa", city: "Lisboa" });
    const photo = await addMedia(plan.id, 1);
    const video = await addMedia(plan.id, 1, { kind: "video", position: 1 });
    expect((await call(`/v1/planes/${plan.id}/medios/${photo.id}/video`)).status).toBe(404);
    expect((await call(`/v1/planes/${plan.id}/medios/${video.id}/imagen`)).status).toBe(404);
    expect((await call(`/v1/planes/${plan.id}/medios/${photo.id}/otra`)).status).toBe(400);
  });

  it("un plan oculto sirve sus medios a quien lo guardó, sin caché pública", async () => {
    const { call, add, addMedia, person, saved } = setup();
    const author = await person("autora@example.test", "Autora");
    const fan = await person("fan@example.test", "Fan");
    const plan = await add({
      title: "Retirado",
      city: "Lisboa",
      status: "hidden",
      authorKind: "profile",
      authorProfileId: author.profileId,
    });
    const photo = await addMedia(plan.id, 1);
    saved.save(fan.profileId, plan.id);
    const url = `/v1/planes/${plan.id}/medios/${photo.id}/imagen`;
    expect((await call(url)).status).toBe(404);
    const res = await call(url, { token: fan.token });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, max-age=31536000, immutable");
  });

  it("los ficheros no gastan el cupo de lectura por IP", async () => {
    const { call, add, addMedia } = setup();
    const plan = await add({ title: "Lisboa", city: "Lisboa" });
    const photo = await addMedia(plan.id, 1);
    for (let i = 0; i < 40; i++) {
      expect((await call(`/v1/planes/${plan.id}/medios/${photo.id}/miniatura`)).status).toBe(200);
    }
    expect((await call("/v1/planes")).status).toBe(200);
  });
});
