import { TripListSchema, TripSchema } from "@app/contracts";
import { describe, expect, it } from "vitest";
import { createApp } from "../../../app.js";
import { testConfig, testIdentidad } from "../../../test-support.js";
import type { AccountDeleted } from "../../identidad/index.js";
import { InMemorySettingsRepository } from "../../sistema/index.js";
import type { Stop } from "../domain/trip.js";

const PASSWORD = "clave-segura-1";
const DOCS = ["terminos-uso@2026-12-19", "privacidad@2026-12-19", "mayoria-edad@2026-12-19"];

const KYOTO = {
  name: "Kioto",
  address: "Japón",
  lat: 35.0116,
  lng: 135.7681,
  source: "search",
  ref: null,
} as const;
const MADRID = { ...KYOTO, name: "Madrid", address: "España", lat: 40.4168, lng: -3.7038 };

const TRIP = { name: "Japón", destination: KYOTO, startDate: "2026-10-14", endDate: "2026-10-17" };

function setup(nowIso = "2026-09-01T10:00:00Z") {
  const identidad = testIdentidad();
  identidad.clock.now = Date.parse(nowIso);
  const app = createApp({
    config: testConfig(),
    settings: new InMemorySettingsRepository("0.1.0"),
    errorReporter: { capture() {} },
    logger: { info() {}, error() {} },
    auth: identidad.auth,
    events: identidad.events,
    rateLimiter: identidad.rateLimiter,
    profiles: identidad.profiles,
    profileRepository: identidad.profileRepository,
    acceptanceRepository: identidad.acceptanceRepository,
    geocoding: identidad.geocoding,
    mapLinks: identidad.mapLinks,
    travelEstimator: identidad.travelEstimator,
    tripRepository: identidad.tripRepository,
    timeZones: identidad.timeZones,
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

  /** Una persona con perfil: devuelve su token y su id de perfil. */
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
    const profile = await me.json<{ id: string }>();
    return { token: session.value.accessToken, profileId: profile.id };
  }

  /** Paradas sembradas directamente en el repositorio (aún no hay rutas de paradas). */
  async function seedStop(tripId: string, dayNumber: number, position = 0) {
    const stop: Stop = {
      id: crypto.randomUUID(),
      tripId,
      dayNumber,
      position,
      place: { ...KYOTO, name: "Fushimi Inari", address: null, source: "map" },
      startTime: null,
      durationMinutes: null,
      estimatedCost: null,
      notes: null,
      travelFromPrevious: null,
      createdAt: new Date(identidad.clock.now),
      updatedAt: new Date(identidad.clock.now),
    };
    await identidad.tripRepository.replaceDayStops(tripId, [dayNumber], [stop]);
    return stop;
  }

  return { app, call, person, seedStop, ...identidad };
}

const errorBody = async (res: Response) =>
  await res.json<{ error: { code: string; details?: Record<string, unknown> } }>();

describe("authentication", () => {
  it("answers 401 without a token on every trip route", async () => {
    const { call } = setup();
    const id = crypto.randomUUID();
    const routes: Array<[string, string, unknown?]> = [
      ["GET", "/v1/viajes"],
      ["POST", "/v1/viajes", TRIP],
      ["GET", `/v1/viajes/${id}`],
      ["PATCH", `/v1/viajes/${id}`, { name: "x" }],
      ["DELETE", `/v1/viajes/${id}`],
      ["POST", `/v1/viajes/${id}/archivar`],
      ["POST", `/v1/viajes/${id}/reabrir`],
    ];
    for (const [method, path, body] of routes) {
      const res = await call(method, path, undefined, body);
      expect(res.status, `${method} ${path}`).toBe(401);
    }
  });
});

describe("POST /v1/viajes", () => {
  it("creates a trip to Kyoto with the destination's time zone and four days", async () => {
    const { call, person } = setup();
    const { token } = await person("ana@example.test", "Ana");
    const res = await call("POST", "/v1/viajes", token, TRIP);
    expect(res.status).toBe(201);
    const trip = TripSchema.parse(await res.json());
    expect(trip).toMatchObject({
      name: "Japón",
      timeZone: "Asia/Tokyo",
      dayCount: 4,
      stopCount: 0,
      status: "upcoming",
      archived: false,
      startDate: "2026-10-14",
      endDate: "2026-10-17",
    });
    expect(trip.days.map((d) => [d.dayNumber, d.date])).toEqual([
      [1, "2026-10-14"],
      [2, "2026-10-15"],
      [3, "2026-10-16"],
      [4, "2026-10-17"],
    ]);
  });

  it("is ongoing, day 1, when the phone is in Madrid on the 13th but it is already the 14th in Tokyo", async () => {
    const { call, person } = setup("2026-10-13T16:30:00Z");
    const { token } = await person("ana@example.test", "Ana");
    const res = await call("POST", "/v1/viajes", token, TRIP);
    expect(TripSchema.parse(await res.json()).status).toBe("ongoing");
  });

  it("answers 200 with the same trip when the same owner repeats the id", async () => {
    const { call, person } = setup();
    const { token } = await person("ana@example.test", "Ana");
    const id = crypto.randomUUID();
    const first = await call("POST", "/v1/viajes", token, { ...TRIP, id });
    expect(first.status).toBe(201);
    const again = await call("POST", "/v1/viajes", token, { ...TRIP, id, name: "Otro nombre" });
    expect(again.status).toBe(200);
    expect(TripSchema.parse(await again.json())).toMatchObject({ id, name: "Japón" });
    const list = TripListSchema.parse(await (await call("GET", "/v1/viajes", token)).json());
    expect(list.trips).toHaveLength(1);
  });

  it("answers 409 ID_CONFLICT when another profile owns the id", async () => {
    const { call, person } = setup();
    const ana = await person("ana@example.test", "Ana");
    const bea = await person("bea@example.test", "Bea");
    const id = crypto.randomUUID();
    await call("POST", "/v1/viajes", ana.token, { ...TRIP, id });
    const res = await call("POST", "/v1/viajes", bea.token, { ...TRIP, id });
    expect(res.status).toBe(409);
    expect((await errorBody(res)).error.code).toBe("ID_CONFLICT");
    const list = await (await call("GET", "/v1/viajes", bea.token)).json();
    expect(list).toEqual({ trips: [] });
  });

  it("rejects more than 90 days with 400", async () => {
    const { call, person } = setup();
    const { token } = await person("ana@example.test", "Ana");
    const res = await call("POST", "/v1/viajes", token, {
      ...TRIP,
      startDate: "2026-01-01",
      endDate: "2026-04-01",
    });
    expect(res.status).toBe(400);
    expect((await errorBody(res)).error.code).toBe("INVALID_REQUEST");
  });
});

describe("GET /v1/viajes", () => {
  it("lists my trips, with stop counts, and never another person's", async () => {
    const { call, person, seedStop } = setup();
    const ana = await person("ana@example.test", "Ana");
    const bea = await person("bea@example.test", "Bea");
    const created = TripSchema.parse(
      await (await call("POST", "/v1/viajes", ana.token, TRIP)).json(),
    );
    await call("POST", "/v1/viajes", bea.token, { ...TRIP, name: "De Bea" });
    await seedStop(created.id, 2);
    const list = TripListSchema.parse(await (await call("GET", "/v1/viajes", ana.token)).json());
    expect(list.trips).toHaveLength(1);
    expect(list.trips[0]).toMatchObject({ id: created.id, stopCount: 1 });
  });
});

describe("GET /v1/viajes/{tripId}", () => {
  it("returns the itinerary with each stop under its day", async () => {
    const { call, person, seedStop } = setup();
    const { token } = await person("ana@example.test", "Ana");
    const created = TripSchema.parse(await (await call("POST", "/v1/viajes", token, TRIP)).json());
    const stop = await seedStop(created.id, 3);
    const res = await call("GET", `/v1/viajes/${created.id}`, token);
    expect(res.status).toBe(200);
    const trip = TripSchema.parse(await res.json());
    expect(trip.stopCount).toBe(1);
    expect(trip.days[2]?.stops.map((s) => s.id)).toEqual([stop.id]);
    expect(trip.days[0]?.stops).toEqual([]);
  });
});

describe("PATCH /v1/viajes/{tripId}", () => {
  it("shortening over days with stops answers 409 TRIP_DAYS_HAVE_STOPS and changes nothing", async () => {
    const { call, person, seedStop } = setup();
    const { token } = await person("ana@example.test", "Ana");
    const created = TripSchema.parse(await (await call("POST", "/v1/viajes", token, TRIP)).json());
    await seedStop(created.id, 4);
    const res = await call("PATCH", `/v1/viajes/${created.id}`, token, { endDate: "2026-10-15" });
    expect(res.status).toBe(409);
    const body = await errorBody(res);
    expect(body.error.code).toBe("TRIP_DAYS_HAVE_STOPS");
    expect(body.error.details).toEqual({ days: [4] });
    const after = TripSchema.parse(
      await (await call("GET", `/v1/viajes/${created.id}`, token)).json(),
    );
    expect(after).toMatchObject({ endDate: "2026-10-17", dayCount: 4, stopCount: 1 });
  });

  it("lists every offending day, in order", async () => {
    const { call, person, seedStop } = setup();
    const { token } = await person("ana@example.test", "Ana");
    const created = TripSchema.parse(await (await call("POST", "/v1/viajes", token, TRIP)).json());
    await seedStop(created.id, 4);
    await seedStop(created.id, 3);
    const res = await call("PATCH", `/v1/viajes/${created.id}`, token, { endDate: "2026-10-15" });
    expect((await errorBody(res)).error.details).toEqual({ days: [3, 4] });
  });

  it("shortening over empty days works", async () => {
    const { call, person, seedStop } = setup();
    const { token } = await person("ana@example.test", "Ana");
    const created = TripSchema.parse(await (await call("POST", "/v1/viajes", token, TRIP)).json());
    await seedStop(created.id, 2);
    const res = await call("PATCH", `/v1/viajes/${created.id}`, token, { endDate: "2026-10-15" });
    expect(res.status).toBe(200);
    expect(TripSchema.parse(await res.json())).toMatchObject({ dayCount: 2, stopCount: 1 });
  });

  it("moving the trip without losing days leaves the stops on the same day numbers", async () => {
    const { call, person, seedStop } = setup();
    const { token } = await person("ana@example.test", "Ana");
    const created = TripSchema.parse(await (await call("POST", "/v1/viajes", token, TRIP)).json());
    const stop = await seedStop(created.id, 4);
    const res = await call("PATCH", `/v1/viajes/${created.id}`, token, {
      startDate: "2026-10-20",
      endDate: "2026-10-23",
    });
    expect(res.status).toBe(200);
    const trip = TripSchema.parse(await res.json());
    expect(trip.days[3]).toMatchObject({ dayNumber: 4, date: "2026-10-23" });
    expect(trip.days[3]?.stops.map((s) => s.id)).toEqual([stop.id]);
  });

  it("recomputes the time zone when the destination changes", async () => {
    const { call, person } = setup();
    const { token } = await person("ana@example.test", "Ana");
    const created = TripSchema.parse(await (await call("POST", "/v1/viajes", token, TRIP)).json());
    const res = await call("PATCH", `/v1/viajes/${created.id}`, token, { destination: MADRID });
    expect(res.status).toBe(200);
    expect(TripSchema.parse(await res.json())).toMatchObject({
      timeZone: "Europe/Madrid",
      destination: { name: "Madrid" },
    });
  });

  it("keeps the time zone when only the name changes", async () => {
    const { call, person } = setup();
    const { token } = await person("ana@example.test", "Ana");
    const created = TripSchema.parse(await (await call("POST", "/v1/viajes", token, TRIP)).json());
    const res = await call("PATCH", `/v1/viajes/${created.id}`, token, { name: "Renombrado" });
    expect(TripSchema.parse(await res.json())).toMatchObject({
      name: "Renombrado",
      timeZone: "Asia/Tokyo",
    });
  });

  it("rejects dates that break the 90 day limit when only one end is sent", async () => {
    const { call, person } = setup();
    const { token } = await person("ana@example.test", "Ana");
    const created = TripSchema.parse(await (await call("POST", "/v1/viajes", token, TRIP)).json());
    const res = await call("PATCH", `/v1/viajes/${created.id}`, token, { endDate: "2027-03-01" });
    expect(res.status).toBe(400);
    const before = await call("PATCH", `/v1/viajes/${created.id}`, token, {
      startDate: "2026-10-18",
    });
    expect(before.status).toBe(400);
  });
});

describe("archive, reopen and delete", () => {
  it("archives, reopens and deletes", async () => {
    const { call, person } = setup();
    const { token } = await person("ana@example.test", "Ana");
    const created = TripSchema.parse(await (await call("POST", "/v1/viajes", token, TRIP)).json());
    const archived = await call("POST", `/v1/viajes/${created.id}/archivar`, token);
    expect(archived.status).toBe(200);
    expect(TripSchema.parse(await archived.json()).archived).toBe(true);
    const reopened = await call("POST", `/v1/viajes/${created.id}/reabrir`, token);
    expect(reopened.status).toBe(200);
    expect(TripSchema.parse(await reopened.json()).archived).toBe(false);
    const deleted = await call("DELETE", `/v1/viajes/${created.id}`, token);
    expect(deleted.status).toBe(204);
    expect((await call("GET", `/v1/viajes/${created.id}`, token)).status).toBe(404);
  });
});

describe("a trip that belongs to someone else", () => {
  it("answers 404 NOT_FOUND on every route, as if it did not exist", async () => {
    const { call, person, tripRepository } = setup();
    const ana = await person("ana@example.test", "Ana");
    const bea = await person("bea@example.test", "Bea");
    const created = TripSchema.parse(
      await (await call("POST", "/v1/viajes", ana.token, TRIP)).json(),
    );
    const id = created.id;
    const routes: Array<[string, string, unknown?]> = [
      ["GET", `/v1/viajes/${id}`],
      ["PATCH", `/v1/viajes/${id}`, { name: "Mío" }],
      ["POST", `/v1/viajes/${id}/archivar`],
      ["POST", `/v1/viajes/${id}/reabrir`],
      ["DELETE", `/v1/viajes/${id}`],
    ];
    for (const [method, path, body] of routes) {
      const res = await call(method, path, bea.token, body);
      expect(res.status, `${method} ${path}`).toBe(404);
      expect((await errorBody(res)).error.code).toBe("NOT_FOUND");
    }
    // Y de verdad no cambió nada.
    expect(await tripRepository.findById(id)).toMatchObject({ name: "Japón", archivedAt: null });
    const missing = await call("GET", `/v1/viajes/${crypto.randomUUID()}`, bea.token);
    expect(missing.status).toBe(404);
  });
});

describe("RGPD", () => {
  it("includes viajes.trips with their stops in the data export", async () => {
    const { call, person, seedStop } = setup();
    const { token } = await person("ana@example.test", "Ana");
    const created = TripSchema.parse(await (await call("POST", "/v1/viajes", token, TRIP)).json());
    const stop = await seedStop(created.id, 1);
    const res = await call("GET", "/v1/perfil/yo/datos", token);
    expect(res.status).toBe(200);
    const data = await res.json<{
      viajes: { trips: Array<{ id: string; name: string; stops: Array<{ id: string }> }> };
    }>();
    expect(data.viajes.trips).toHaveLength(1);
    expect(data.viajes.trips[0]).toMatchObject({ id: created.id, name: "Japón" });
    expect(data.viajes.trips[0]?.stops.map((s) => s.id)).toEqual([stop.id]);
  });

  it("exports an empty list when there are no trips", async () => {
    const { call, person } = setup();
    const { token } = await person("ana@example.test", "Ana");
    const data = await (
      await call("GET", "/v1/perfil/yo/datos", token)
    ).json<{
      viajes: { trips: unknown[] };
    }>();
    expect(data.viajes.trips).toEqual([]);
  });

  it("deletes the trips of the deleted account and only those", async () => {
    const { call, person, events, tripRepository, clock } = setup();
    const ana = await person("ana@example.test", "Ana");
    const bea = await person("bea@example.test", "Bea");
    const anas = TripSchema.parse(await (await call("POST", "/v1/viajes", ana.token, TRIP)).json());
    const beas = TripSchema.parse(await (await call("POST", "/v1/viajes", bea.token, TRIP)).json());
    const event: AccountDeleted = {
      type: "identidad.AccountDeleted",
      occurredAt: new Date(clock.now),
      authId: "auth-ana",
      profileId: ana.profileId,
    };
    await events.publish(event);
    expect(await tripRepository.findById(anas.id)).toBeNull();
    expect(await tripRepository.findById(beas.id)).not.toBeNull();
  });
});
