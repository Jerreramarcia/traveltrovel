import { TripListSchema, TripSchema } from "@app/contracts";
import { describe, expect, it } from "vitest";
import type { AccountDeleted } from "../../identidad/index.js";
import { errorBody, MADRID, setup, TRIP } from "./trip-test-app.js";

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

describe("trip currency", () => {
  it("uses the profile's currency when the trip is created without one", async () => {
    const { call, person } = setup();
    const { token } = await person("ana@example.test", "Ana");
    const patched = await call("PATCH", "/v1/perfil/yo", token, { currency: "JPY" });
    expect(patched.status).toBe(200);
    const created = await call("POST", "/v1/viajes", token, TRIP);
    expect(TripSchema.parse(await created.json()).currency).toBe("JPY");
  });

  it("keeps the requested currency over the profile's", async () => {
    const { call, person } = setup();
    const { token } = await person("ana@example.test", "Ana");
    const created = await call("POST", "/v1/viajes", token, { ...TRIP, currency: "CHF" });
    const trip = TripSchema.parse(await created.json());
    expect(trip.currency).toBe("CHF");
    const list = TripListSchema.parse(await (await call("GET", "/v1/viajes", token)).json());
    expect(list.trips[0]?.currency).toBe("CHF");
  });

  it("changes the currency while the trip has no expenses", async () => {
    const { call, person } = setup("2026-09-01T10:00:00Z", {
      hasActivity: () => Promise.resolve(false),
    });
    const { token } = await person("ana@example.test", "Ana");
    const created = TripSchema.parse(await (await call("POST", "/v1/viajes", token, TRIP)).json());
    const res = await call("PATCH", `/v1/viajes/${created.id}`, token, { currency: "USD" });
    expect(res.status).toBe(200);
    expect(TripSchema.parse(await res.json()).currency).toBe("USD");
  });

  it("answers 409 TRIP_CURRENCY_LOCKED when the trip has expenses and changes nothing", async () => {
    const { call, person } = setup("2026-09-01T10:00:00Z", {
      hasActivity: () => Promise.resolve(true),
    });
    const { token } = await person("ana@example.test", "Ana");
    const created = TripSchema.parse(await (await call("POST", "/v1/viajes", token, TRIP)).json());
    const other = created.currency === "USD" ? "GBP" : "USD";
    const res = await call("PATCH", `/v1/viajes/${created.id}`, token, { currency: other });
    expect(res.status).toBe(409);
    expect((await errorBody(res)).error.code).toBe("TRIP_CURRENCY_LOCKED");
    const after = await call("GET", `/v1/viajes/${created.id}`, token);
    expect(TripSchema.parse(await after.json()).currency).toBe(created.currency);
  });

  it("lets the same currency through even with expenses", async () => {
    const { call, person } = setup("2026-09-01T10:00:00Z", {
      hasActivity: () => Promise.resolve(true),
    });
    const { token } = await person("ana@example.test", "Ana");
    const created = TripSchema.parse(await (await call("POST", "/v1/viajes", token, TRIP)).json());
    const res = await call("PATCH", `/v1/viajes/${created.id}`, token, {
      currency: created.currency,
      name: "Renombrado",
    });
    expect(res.status).toBe(200);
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

  // De extremo a extremo: ahora lo hace `grupo` al recibir AccountDeleted.
  it("deleting an account deletes the trips where it was alone, and only those", async () => {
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
