import { PlaceSchema, TravelSchema } from "@app/contracts";
import { describe, expect, it } from "vitest";
import { createApp } from "../../../app.js";
import { testConfig, testIdentidad } from "../../../test-support.js";
import { InMemorySettingsRepository } from "../../sistema/index.js";
import {
  PlacesUnavailableError,
  type Geocoding,
  type MapLinkResolver,
  type TravelTimeEstimator,
} from "../application/ports.js";
import type { Coordinates } from "../domain/place.js";
import { InMemoryGeocoding, LinkMapResolver, StraightLineEstimator } from "../index.js";

const PASSWORD = "clave-segura-1";
const GOOGLE_LINK = "https://www.google.com/maps/place/Fushimi+Inari+Taisha/@34.9671,135.7727,17z";

const neverFetch = (() => Promise.reject(new Error("no network in tests"))) as typeof fetch;

type SetupOptions = {
  geocoding?: Geocoding;
  links?: MapLinkResolver;
  estimator?: TravelTimeEstimator;
};

function setup(options: SetupOptions = {}) {
  const identidad = testIdentidad();
  const logged: string[] = [];
  const captured: unknown[] = [];
  const geocoding = options.geocoding ?? new InMemoryGeocoding();
  const app = createApp({
    config: testConfig(),
    settings: new InMemorySettingsRepository("0.1.0"),
    errorReporter: { capture: (e) => void captured.push(e) },
    logger: {
      info: (m, f) => void logged.push(`${m} ${JSON.stringify(f)}`),
      error: (m, f) => void logged.push(`${m} ${JSON.stringify(f)}`),
    },
    auth: identidad.auth,
    events: identidad.events,
    rateLimiter: identidad.rateLimiter,
    profiles: identidad.profiles,
    profileRepository: identidad.profileRepository,
    acceptanceRepository: identidad.acceptanceRepository,
    geocoding,
    mapLinks: options.links ?? new LinkMapResolver({ fetch: neverFetch, geocoding }),
    travelEstimator: options.estimator ?? new StraightLineEstimator(),
    tripRepository: identidad.tripRepository,
    groupRepository: identidad.groupRepository,
    notificationRepository: identidad.notificationRepository,
    expenseRepository: identidad.expenseRepository,
    exchangeRates: identidad.exchangeRates,
    receiptOcr: identidad.receiptOcr,
    timeZones: identidad.timeZones,
    bookingRepository: identidad.bookingRepository,
    photoRepository: identidad.photoRepository,
    videoRepository: identidad.videoRepository,
    memoryRepository: identidad.memoryRepository,
    planMediaRepository: identidad.planMediaRepository,
    planRepository: identidad.planRepository,
    searchIndex: identidad.searchIndex,
    savedRepository: identidad.savedRepository,
    reviewRepository: identidad.reviewRepository,
    reportRepository: identidad.reportRepository,
    fileStorage: identidad.fileStorage,
    now: () => identidad.clock.now,
  });

  const get = async (path: string, token?: string) =>
    await app.request(path, { headers: token ? { authorization: `Bearer ${token}` } : {} });
  const post = async (path: string, body: unknown, token?: string) =>
    await app.request(path, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
    });

  async function token(email = "ana@example.test") {
    await identidad.auth.register({ name: "Ana", email, password: PASSWORD });
    identidad.auth.markVerified(email);
    const session = await identidad.auth.signIn(email, PASSWORD);
    if (!session.ok) throw new Error("signIn falló");
    return session.value.accessToken;
  }

  return { app, get, post, token, logged, captured, ...identidad };
}

const errorCode = async (res: Response) =>
  (await res.json<{ error: { code: string } }>()).error.code;

const failing: Geocoding = {
  search: () => Promise.reject(new PlacesUnavailableError()),
  reverse: () => Promise.reject(new PlacesUnavailableError()),
};

describe("authentication", () => {
  it("answers 401 without a token on every route", async () => {
    const { get, post } = setup();
    const res = await get("/v1/lugares/buscar?q=plaza");
    expect(res.status).toBe(401);
    expect(await errorCode(res)).toBe("UNAUTHENTICATED");
    for (const [path, body] of [
      ["/v1/lugares/inverso", { lat: 40.4, lng: -3.7 }],
      ["/v1/lugares/traslado", { fromLat: 1, fromLng: 2, toLat: 3, toLng: 4 }],
      ["/v1/lugares/enlace", { text: GOOGLE_LINK }],
    ] as const) {
      const denied = await post(path, body);
      expect(denied.status, path).toBe(401);
      expect(await errorCode(denied)).toBe("UNAUTHENTICATED");
    }
  });
});

describe("GET /v1/lugares/buscar", () => {
  it("returns places that match", async () => {
    const { get, token } = setup();
    const res = await get("/v1/lugares/buscar?q=plaza", await token());
    expect(res.status).toBe(200);
    const body = await res.json<{ places: unknown[] }>();
    const places = body.places.map((p) => PlaceSchema.parse(p));
    expect(places.map((p) => p.name)).toEqual(["Plaza Mayor", "Plaza de España"]);
  });

  it("passes limit, and near only when both lat and lng arrive", async () => {
    const seen: Array<{ near?: Coordinates; limit: number }> = [];
    const geocoding: Geocoding = {
      search: (_q, opts) => {
        seen.push(opts);
        return Promise.resolve([]);
      },
      reverse: () => Promise.resolve(null),
    };
    const { get, token } = setup({ geocoding });
    const t = await token();
    await get("/v1/lugares/buscar?q=plaza&limit=3&lat=40.4&lng=-3.7", t);
    await get("/v1/lugares/buscar?q=plaza", t);
    await get("/v1/lugares/buscar?q=plaza&lat=40.4", t);
    await get("/v1/lugares/buscar?q=plaza&lat=&lng=", t);
    expect(seen).toEqual([
      { near: { lat: 40.4, lng: -3.7 }, limit: 3 },
      { limit: 8 },
      { limit: 8 },
      { limit: 8 },
    ]);
  });

  it("rejects a short query with 400", async () => {
    const { get, token } = setup();
    const res = await get("/v1/lugares/buscar?q=ab", await token());
    expect(res.status).toBe(400);
    expect(await errorCode(res)).toBe("INVALID_REQUEST");
  });

  it("answers 503 PLACES_UNAVAILABLE when the provider is down, never 500", async () => {
    const { get, token } = setup({ geocoding: failing });
    const res = await get("/v1/lugares/buscar?q=plaza", await token());
    expect(res.status).toBe(503);
    expect(await errorCode(res)).toBe("PLACES_UNAVAILABLE");
  });
});

describe("POST /v1/lugares/inverso", () => {
  const inverso = "/v1/lugares/inverso";

  it("returns the place at the point as a map place", async () => {
    const { post, token } = setup();
    const found = await post(inverso, { lat: 40.4169, lng: -3.70345 }, await token());
    expect(found.status).toBe(200);
    const body = await found.json<{ place: unknown }>();
    expect(PlaceSchema.parse(body.place)).toMatchObject({
      name: "Puerta del Sol",
      source: "map",
    });
  });

  it("answers with the coordinates as the name when nothing is known at the point", async () => {
    const { post, token } = setup();
    const res = await post(inverso, { lat: 10, lng: 10.123456 }, await token());
    expect(res.status).toBe(200);
    const body = await res.json<{ place: unknown }>();
    expect(PlaceSchema.parse(body.place)).toEqual({
      name: "10.00000, 10.12346",
      address: null,
      lat: 10,
      lng: 10.123456,
      source: "map",
      ref: null,
    });
  });

  it("answers with the coordinates as the name when the provider is down, never 503", async () => {
    const { post, token } = setup({ geocoding: failing });
    const res = await post(inverso, { lat: 40.4, lng: -3.7 }, await token());
    expect(res.status).toBe(200);
    const body = await res.json<{ place: unknown }>();
    expect(PlaceSchema.parse(body.place)).toMatchObject({
      name: "40.40000, -3.70000",
      lat: 40.4,
      lng: -3.7,
      source: "map",
    });
  });

  it("still lets unexpected errors through as 500", async () => {
    const geocoding: Geocoding = { ...failing, reverse: () => Promise.reject(new Error("boom")) };
    const { post, token } = setup({ geocoding });
    expect((await post(inverso, { lat: 40.4, lng: -3.7 }, await token())).status).toBe(500);
  });

  it("rejects a missing, empty or out-of-range coordinate with 400 instead of using 0", async () => {
    const { post, token } = setup();
    const t = await token();
    for (const body of [
      { lng: -3.7 },
      { lat: "", lng: -3.7 },
      { lat: null, lng: -3.7 },
      { lat: 91, lng: 0 },
      { lat: 0, lng: -181 },
    ]) {
      expect((await post(inverso, body, t)).status, JSON.stringify(body)).toBe(400);
    }
  });

  it("is no longer served over GET, so a position never travels in a URL", async () => {
    const { get, token } = setup();
    expect((await get("/v1/lugares/inverso?lat=40.4&lng=-3.7", await token())).status).toBe(404);
  });
});

describe("POST /v1/lugares/enlace", () => {
  it("resolves a Google Maps link", async () => {
    const { post, token } = setup();
    const res = await post("/v1/lugares/enlace", { text: GOOGLE_LINK }, await token());
    expect(res.status).toBe(200);
    const body = await res.json<{ place: unknown }>();
    expect(PlaceSchema.parse(body.place)).toMatchObject({
      name: "Fushimi Inari Taisha",
      lat: 34.9671,
      lng: 135.7727,
      source: "link",
    });
  });

  it("answers 400 PLACE_LINK_UNRECOGNIZED for text that resolves to nothing", async () => {
    const { post, token } = setup();
    const t = await token();
    for (const text of ["nada que ver aquí", "https://evil.example/maps"]) {
      const res = await post("/v1/lugares/enlace", { text }, t);
      expect(res.status, text).toBe(400);
      expect(await errorCode(res)).toBe("PLACE_LINK_UNRECOGNIZED");
    }
  });

  it("answers 503 when the provider is down", async () => {
    const { post, token } = setup({ geocoding: failing });
    const res = await post("/v1/lugares/enlace", { text: "Rua Augusta" }, await token());
    expect(res.status).toBe(503);
    expect(await errorCode(res)).toBe("PLACES_UNAVAILABLE");
  });
});

describe("rate limit: 30 per 60 s per profile on buscar, inverso and enlace", () => {
  it("answers 429 on the 31st request, still 200 for another profile, and resets after 60 s", async () => {
    const { get, token, clock } = setup();
    const ana = await token("ana@example.test");
    const luis = await token("luis@example.test");
    for (let i = 0; i < 30; i++) {
      expect((await get("/v1/lugares/buscar?q=plaza", ana)).status).toBe(200);
    }
    const blocked = await get("/v1/lugares/buscar?q=plaza", ana);
    expect(blocked.status).toBe(429);
    expect(await errorCode(blocked)).toBe("RATE_LIMITED");
    expect((await get("/v1/lugares/buscar?q=plaza", luis)).status).toBe(200);
    clock.now += 61_000;
    expect((await get("/v1/lugares/buscar?q=plaza", ana)).status).toBe(200);
  });

  it("counts the three routes together", async () => {
    const { get, post, token } = setup();
    const t = await token();
    for (let i = 0; i < 10; i++) {
      await get("/v1/lugares/buscar?q=plaza", t);
      await post("/v1/lugares/inverso", { lat: 40.4, lng: -3.7 }, t);
      await post("/v1/lugares/enlace", { text: GOOGLE_LINK }, t);
    }
    const blocked = await post("/v1/lugares/inverso", { lat: 40.4, lng: -3.7 }, t);
    expect(blocked.status).toBe(429);
    expect(await errorCode(blocked)).toBe("RATE_LIMITED");
  });
});

describe("POST /v1/lugares/traslado", () => {
  const path = "/v1/lugares/traslado";
  const body = { fromLat: 40.4169, fromLng: -3.70345, toLat: 40.41553, toLng: -3.70742 };

  it("estimates the walk and has no rate limit", async () => {
    const { post, token } = setup();
    const t = await token();
    const res = await post(path, body, t);
    expect(res.status).toBe(200);
    expect(TravelSchema.parse(await res.json())).toMatchObject({ mode: "walk" });
    for (let i = 0; i < 40; i++) expect((await post(path, body, t)).status).toBe(200);
  });

  it("rejects a missing, empty or out-of-range coordinate with 400 instead of using 0", async () => {
    const { post, token } = setup();
    const t = await token();
    const missing = { fromLng: body.fromLng, toLat: body.toLat, toLng: body.toLng };
    for (const bad of [
      missing,
      { ...body, fromLat: "" },
      { ...body, toLng: 181 },
      { ...body, toLat: -91 },
    ]) {
      expect((await post(path, bad, t)).status, JSON.stringify(bad)).toBe(400);
    }
  });

  it("is no longer served over GET, so a position never travels in a URL", async () => {
    const { get, token } = setup();
    const url = "/v1/lugares/traslado?fromLat=40.4&fromLng=-3.7&toLat=40.5&toLng=-3.6";
    expect((await get(url, await token())).status).toBe(404);
  });

  it("never sends the coordinates to the logger or the error reporter", async () => {
    const boom: TravelTimeEstimator = { estimate: () => Promise.reject(new Error("boom")) };
    const ok = setup();
    const bad = setup({ estimator: boom });
    for (const s of [ok, bad]) {
      const t = await s.token();
      await s.post(path, body, t);
      await s.post(path, { ...body, toLng: "xx" }, t);
    }
    const everything = JSON.stringify([ok.logged, ok.captured, bad.logged, bad.captured]);
    expect(everything).not.toMatch(/40\.4169|3\.70345|40\.41553|3\.70742|fromLat/);
    expect(bad.captured).toHaveLength(1);
  });
});

describe("OpenAPI document", () => {
  type Param = { name: string; required?: boolean; schema: { type?: unknown } };
  const doc = () =>
    setup().app.getOpenAPI31Document({ openapi: "3.1.0", info: { title: "t", version: "1" } });
  const paramsOf = (path: string): Param[] =>
    (doc().paths?.[path]?.get?.parameters ?? []) as Param[];

  it("takes the coordinates of inverso and traslado in a POST body, never in the URL", () => {
    for (const path of ["/v1/lugares/inverso", "/v1/lugares/traslado"]) {
      const item = doc().paths?.[path];
      expect(item?.get, path).toBeUndefined();
      expect(item?.post?.parameters ?? [], path).toEqual([]);
      expect(item?.post?.requestBody, path).toBeDefined();
    }
  });

  it("marks the lat and lng of buscar as optional plain numbers", () => {
    const params = paramsOf("/v1/lugares/buscar").filter((p) => /^l(at|ng)$/.test(p.name));
    expect(params).toHaveLength(2);
    for (const p of params) {
      expect(p.required, p.name).toBe(false);
      expect(p.schema.type, p.name).toBe("number");
    }
  });
});
