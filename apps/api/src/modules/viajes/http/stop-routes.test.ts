import { TripSchema, type Trip } from "@app/contracts";
import { describe, expect, it } from "vitest";
import { errorBody, KYOTO, setup, TRIP } from "./trip-test-app.js";

const place = (name: string, lat: number, lng: number) => ({
  name,
  address: null,
  lat,
  lng,
  source: "map" as const,
  ref: null,
});
const PLACES = {
  A: place("A", 35.0, 135.0),
  B: place("B", 35.01, 135.0),
  C: place("C", 35.02, 135.0),
  D: place("D", 35.03, 135.0),
  E: place("E", 35.05, 135.0),
};

async function started() {
  const ctx = setup();
  const { token } = await ctx.person("ana@example.test", "Ana");
  const res = await ctx.call("POST", "/v1/viajes", token, TRIP);
  const trip = TripSchema.parse(await res.json());
  const base = `/v1/viajes/${trip.id}`;

  const add = async (
    name: keyof typeof PLACES,
    dayNumber: number,
    startTime: string | null = null,
    extra: object = {},
  ) => {
    const r = await ctx.call("POST", `${base}/paradas`, token, {
      place: PLACES[name],
      dayNumber,
      startTime,
      ...extra,
    });
    expect(r.status).toBe(201);
    return TripSchema.parse(await r.json());
  };
  /** Día 1 como en el plan: A 09:00, B 11:00, C sin hora, D 17:00. */
  const seedDay1 = async () => {
    await add("A", 1, "09:00");
    await add("B", 1, "11:00");
    await add("C", 1);
    return await add("D", 1, "17:00");
  };
  return { ...ctx, token, trip, base, add, seedDay1 };
}

const day = (trip: Trip, dayNumber: number) => trip.days[dayNumber - 1]?.stops ?? [];
const names = (trip: Trip, dayNumber: number) =>
  day(trip, dayNumber).map((s) => `${s.place.name}${s.startTime ? ` ${s.startTime}` : ""}`);
const idOf = (trip: Trip, dayNumber: number, name: string) => {
  const found = day(trip, dayNumber).find((s) => s.place.name === name);
  if (!found) throw new Error(`no stop ${name}`);
  return found.id;
};

describe("authentication", () => {
  it("answers 401 without a token on every stop route", async () => {
    const { call } = setup();
    const id = crypto.randomUUID();
    const routes: Array<[string, string, unknown?]> = [
      ["POST", `/v1/viajes/${id}/paradas`, { place: KYOTO, dayNumber: 1 }],
      ["PATCH", `/v1/viajes/${id}/paradas/${id}`, { notes: "x" }],
      ["DELETE", `/v1/viajes/${id}/paradas/${id}`],
      ["POST", `/v1/viajes/${id}/paradas/${id}/mover`, { dayNumber: 1, index: 0 }],
    ];
    for (const [method, path, body] of routes) {
      const res = await call(method, path, undefined, body);
      expect(res.status, `${method} ${path}`).toBe(401);
    }
  });
});

describe("POST /v1/viajes/{tripId}/paradas", () => {
  it("adds a stop without a time at the end of the day, with every field stored", async () => {
    const { add, seedDay1 } = await started();
    await seedDay1();
    const trip = await add("E", 1, null, {
      durationMinutes: 90,
      estimatedCost: { amountMinor: 1500, currency: "EUR" },
      notes: "Sin cola",
    });
    expect(names(trip, 1)).toEqual(["A 09:00", "B 11:00", "C", "D 17:00", "E"]);
    expect(day(trip, 1).at(-1)).toMatchObject({
      durationMinutes: 90,
      estimatedCost: { amountMinor: 1500, currency: "EUR" },
      notes: "Sin cola",
      position: 4,
    });
    expect(trip.stopCount).toBe(5);
  });

  it("puts a stop at 13:00 between B and D", async () => {
    const { add, seedDay1 } = await started();
    await seedDay1();
    const trip = await add("E", 1, "13:00");
    expect(names(trip, 1)).toEqual(["A 09:00", "B 11:00", "C", "E 13:00", "D 17:00"]);
    expect(day(trip, 1).map((s) => s.position)).toEqual([0, 1, 2, 3, 4]);
  });

  it("leaves the first stop of each day without travel and estimates the rest in a straight line", async () => {
    const { add } = await started();
    await add("A", 1);
    await add("B", 1);
    await add("C", 1);
    const trip = await add("D", 2);
    expect(day(trip, 1)[0]?.travelFromPrevious).toBeNull();
    for (const stop of day(trip, 1).slice(1)) {
      expect(stop.travelFromPrevious).toMatchObject({ mode: "walk", estimator: "straight-line" });
      expect(Number.isInteger(stop.travelFromPrevious?.distanceMeters)).toBe(true);
      expect(stop.travelFromPrevious?.minutes).toBeGreaterThanOrEqual(1);
    }
    expect(day(trip, 2)[0]?.travelFromPrevious).toBeNull();
  });

  it("recomputes the travel of the stop that follows when one is inserted before it", async () => {
    const { add } = await started();
    await add("A", 1, "09:00");
    const before = await add("D", 1, "17:00");
    const direct = day(before, 1)[1]?.travelFromPrevious?.distanceMeters ?? 0;
    const after = await add("B", 1, "12:00");
    expect(names(after, 1)).toEqual(["A 09:00", "B 12:00", "D 17:00"]);
    expect(day(after, 1)[2]?.travelFromPrevious?.distanceMeters).toBeLessThan(direct);
  });

  it("answers 400 INVALID_REQUEST for a day beyond the trip's last day, and stores nothing", async () => {
    const { call, token, base, trip } = await started();
    expect(trip.dayCount).toBe(4);
    const res = await call("POST", `${base}/paradas`, token, { place: PLACES.A, dayNumber: 5 });
    expect(res.status).toBe(400);
    expect((await errorBody(res)).error.code).toBe("INVALID_REQUEST");
    const after = await call("GET", base, token);
    expect(TripSchema.parse(await after.json()).stopCount).toBe(0);
  });

  it("is idempotent for an id the same trip already has", async () => {
    const { call, token, base, add } = await started();
    const id = crypto.randomUUID();
    await add("A", 1, null, { id });
    const again = await call("POST", `${base}/paradas`, token, {
      id,
      place: PLACES.B,
      dayNumber: 2,
    });
    expect(again.status).toBe(201);
    const trip = TripSchema.parse(await again.json());
    expect(trip.stopCount).toBe(1);
    expect(names(trip, 1)).toEqual(["A"]);
  });

  it("answers 409 ID_CONFLICT when the id belongs to a stop of another trip", async () => {
    const { call, token, base, add } = await started();
    const id = crypto.randomUUID();
    await add("A", 1, null, { id });
    const other = TripSchema.parse(await (await call("POST", "/v1/viajes", token, TRIP)).json());
    const res = await call("POST", `/v1/viajes/${other.id}/paradas`, token, {
      id,
      place: PLACES.B,
      dayNumber: 1,
    });
    expect(res.status).toBe(409);
    expect((await errorBody(res)).error.code).toBe("ID_CONFLICT");
    const mine = await call("GET", base, token);
    expect(TripSchema.parse(await mine.json()).stopCount).toBe(1);
  });

  it("answers 404 for someone else's trip", async () => {
    const { call, base, person } = await started();
    const bea = await person("bea@example.test", "Bea");
    const res = await call("POST", `${base}/paradas`, bea.token, {
      place: PLACES.A,
      dayNumber: 1,
    });
    expect(res.status).toBe(404);
  });
});

describe("PATCH /v1/viajes/{tripId}/paradas/{stopId}", () => {
  it("places a stop that gets a time between A and B", async () => {
    const { call, token, base, seedDay1 } = await started();
    const trip = await seedDay1();
    const res = await call("PATCH", `${base}/paradas/${idOf(trip, 1, "C")}`, token, {
      startTime: "10:00",
    });
    expect(res.status).toBe(200);
    const updated = TripSchema.parse(await res.json());
    expect(names(updated, 1)).toEqual(["A 09:00", "C 10:00", "B 11:00", "D 17:00"]);
    expect(day(updated, 1).map((s) => s.position)).toEqual([0, 1, 2, 3]);
  });

  it("keeps a stop in place when its new time still fits, and moves it when it does not", async () => {
    const { call, token, base, seedDay1 } = await started();
    const trip = await seedDay1();
    const patch = async (name: string, startTime: string) =>
      TripSchema.parse(
        await (
          await call("PATCH", `${base}/paradas/${idOf(trip, 1, name)}`, token, { startTime })
        ).json(),
      );
    expect(names(await patch("B", "12:00"), 1)).toEqual(["A 09:00", "B 12:00", "C", "D 17:00"]);
    expect(names(await patch("B", "18:00"), 1)).toEqual(["A 09:00", "C", "D 17:00", "B 18:00"]);
  });

  it("keeps an untimed stop between untimed ones when the time fits", async () => {
    const { call, token, base, add } = await started();
    await add("A", 1, "09:00");
    await add("B", 1);
    const trip = await add("C", 1);
    const res = await call("PATCH", `${base}/paradas/${idOf(trip, 1, "B")}`, token, {
      startTime: "10:00",
    });
    expect(names(TripSchema.parse(await res.json()), 1)).toEqual(["A 09:00", "B 10:00", "C"]);
  });

  it("clearing the time keeps the stop where it is", async () => {
    const { call, token, base, seedDay1 } = await started();
    const trip = await seedDay1();
    const res = await call("PATCH", `${base}/paradas/${idOf(trip, 1, "B")}`, token, {
      startTime: null,
    });
    expect(names(TripSchema.parse(await res.json()), 1)).toEqual(["A 09:00", "B", "C", "D 17:00"]);
  });

  it("changes the other fields without moving the stop", async () => {
    const { call, token, base, seedDay1 } = await started();
    const trip = await seedDay1();
    const res = await call("PATCH", `${base}/paradas/${idOf(trip, 1, "B")}`, token, {
      notes: "Reservar",
      durationMinutes: 60,
      estimatedCost: { amountMinor: 2000, currency: "JPY" },
    });
    const updated = TripSchema.parse(await res.json());
    expect(names(updated, 1)).toEqual(["A 09:00", "B 11:00", "C", "D 17:00"]);
    expect(day(updated, 1)[1]).toMatchObject({
      notes: "Reservar",
      durationMinutes: 60,
      estimatedCost: { amountMinor: 2000, currency: "JPY" },
    });
  });

  it("recomputes the travel when the place changes", async () => {
    const { call, token, base, seedDay1 } = await started();
    const trip = await seedDay1();
    const before = day(trip, 1)[1]?.travelFromPrevious?.distanceMeters ?? 0;
    const res = await call("PATCH", `${base}/paradas/${idOf(trip, 1, "B")}`, token, {
      place: PLACES.E,
    });
    const updated = TripSchema.parse(await res.json());
    expect(day(updated, 1)[1]?.place.name).toBe("E");
    expect(day(updated, 1)[1]?.travelFromPrevious?.distanceMeters).toBeGreaterThan(before);
    expect(day(updated, 1)[2]?.travelFromPrevious?.distanceMeters).not.toBe(
      day(trip, 1)[2]?.travelFromPrevious?.distanceMeters,
    );
  });
});

describe("DELETE /v1/viajes/{tripId}/paradas/{stopId}", () => {
  it("removes the stop, renumbers the day and recomputes the travel", async () => {
    const { call, token, base, seedDay1 } = await started();
    const trip = await seedDay1();
    const res = await call("DELETE", `${base}/paradas/${idOf(trip, 1, "A")}`, token);
    expect(res.status).toBe(200);
    const updated = TripSchema.parse(await res.json());
    expect(names(updated, 1)).toEqual(["B 11:00", "C", "D 17:00"]);
    expect(day(updated, 1).map((s) => s.position)).toEqual([0, 1, 2]);
    expect(day(updated, 1)[0]?.travelFromPrevious).toBeNull();
  });
});

describe("POST /v1/viajes/{tripId}/paradas/{stopId}/mover", () => {
  const move = async (
    ctx: Awaited<ReturnType<typeof started>>,
    trip: Trip,
    name: string,
    dayNumber: number,
    index: number,
    from = 1,
  ) =>
    await ctx.call("POST", `${ctx.base}/paradas/${idOf(trip, from, name)}/mover`, ctx.token, {
      dayNumber,
      index,
    });

  it("drops D first: it loses its time and stays first", async () => {
    const ctx = await started();
    const trip = await ctx.seedDay1();
    const res = await move(ctx, trip, "D", 1, 0);
    expect(res.status).toBe(200);
    expect(names(TripSchema.parse(await res.json()), 1)).toEqual(["D", "A 09:00", "B 11:00", "C"]);
  });

  it("keeps 11:00 for B behind C", async () => {
    const ctx = await started();
    const trip = await ctx.seedDay1();
    const res = await move(ctx, trip, "B", 1, 2);
    expect(names(TripSchema.parse(await res.json()), 1)).toEqual([
      "A 09:00",
      "C",
      "B 11:00",
      "D 17:00",
    ]);
  });

  it("clears A when it goes behind D", async () => {
    const ctx = await started();
    const trip = await ctx.seedDay1();
    const res = await move(ctx, trip, "A", 1, 3);
    expect(names(TripSchema.parse(await res.json()), 1)).toEqual(["B 11:00", "C", "D 17:00", "A"]);
  });

  it("keeps an 11:00 stop dropped between 11:00 and 12:00", async () => {
    const ctx = await started();
    await ctx.add("A", 1, "11:00");
    await ctx.add("B", 1, "12:00");
    const trip = await ctx.add("C", 1, "11:00");
    expect(names(trip, 1)).toEqual(["A 11:00", "C 11:00", "B 12:00"]);
    const res = await move(ctx, trip, "C", 1, 1);
    expect(names(TripSchema.parse(await res.json()), 1)).toEqual(["A 11:00", "C 11:00", "B 12:00"]);
  });

  it("moves D to day 2 before E 08:00: D loses its time and day 1 is renumbered with fresh travel", async () => {
    const ctx = await started();
    const trip1 = await ctx.seedDay1();
    await ctx.add("E", 2, "08:00");
    const res = await move(ctx, trip1, "D", 2, 0);
    const trip = TripSchema.parse(await res.json());
    expect(names(trip, 2)).toEqual(["D", "E 08:00"]);
    expect(day(trip, 2).map((s) => [s.position, s.dayNumber])).toEqual([
      [0, 2],
      [1, 2],
    ]);
    expect(day(trip, 2)[0]?.travelFromPrevious).toBeNull();
    expect(day(trip, 2)[1]?.travelFromPrevious).toMatchObject({ estimator: "straight-line" });
    expect(names(trip, 1)).toEqual(["A 09:00", "B 11:00", "C"]);
    expect(day(trip, 1).map((s) => s.position)).toEqual([0, 1, 2]);
    expect(day(trip, 1)[0]?.travelFromPrevious).toBeNull();
    expect(day(trip, 1)[2]?.travelFromPrevious).toEqual(day(trip1, 1)[2]?.travelFromPrevious);
  });

  it("clamps an index past the end to the end of the day", async () => {
    const ctx = await started();
    const trip = await ctx.seedDay1();
    const res = await move(ctx, trip, "C", 3, 99);
    const moved = TripSchema.parse(await res.json());
    expect(names(moved, 3)).toEqual(["C"]);
    expect(names(moved, 1)).toEqual(["A 09:00", "B 11:00", "D 17:00"]);
  });

  it("answers 400 for a day beyond the trip's last day and changes nothing", async () => {
    const ctx = await started();
    const trip = await ctx.seedDay1();
    const res = await move(ctx, trip, "D", 5, 0);
    expect(res.status).toBe(400);
    expect((await errorBody(res)).error.code).toBe("INVALID_REQUEST");
    const after = TripSchema.parse(await (await ctx.call("GET", ctx.base, ctx.token)).json());
    expect(names(after, 1)).toEqual(["A 09:00", "B 11:00", "C", "D 17:00"]);
  });
});

describe("a stop that is not in this trip", () => {
  it("answers 404 NOT_FOUND on patch, delete and move, and touches nothing", async () => {
    const ctx = await started();
    const other = TripSchema.parse(
      await (await ctx.call("POST", "/v1/viajes", ctx.token, TRIP)).json(),
    );
    const foreign = await ctx.call("POST", `/v1/viajes/${other.id}/paradas`, ctx.token, {
      place: PLACES.A,
      dayNumber: 1,
    });
    const foreignId = idOf(TripSchema.parse(await foreign.json()), 1, "A");
    const url = `${ctx.base}/paradas/${foreignId}`;

    const responses = [
      await ctx.call("PATCH", url, ctx.token, { notes: "x" }),
      await ctx.call("DELETE", url, ctx.token),
      await ctx.call("POST", `${url}/mover`, ctx.token, { dayNumber: 1, index: 0 }),
      await ctx.call("PATCH", `${ctx.base}/paradas/${crypto.randomUUID()}`, ctx.token, {
        notes: "x",
      }),
    ];
    for (const res of responses) {
      expect(res.status).toBe(404);
      expect((await errorBody(res)).error.code).toBe("NOT_FOUND");
    }
    const intact = TripSchema.parse(
      await (await ctx.call("GET", `/v1/viajes/${other.id}`, ctx.token)).json(),
    );
    expect(names(intact, 1)).toEqual(["A"]);
    expect(intact.days[0]?.stops[0]?.notes).toBeNull();
  });

  it("answers 404 when another person tries to edit my stop", async () => {
    const ctx = await started();
    const trip = await ctx.seedDay1();
    const bea = await ctx.person("bea@example.test", "Bea");
    const res = await ctx.call("DELETE", `${ctx.base}/paradas/${idOf(trip, 1, "A")}`, bea.token);
    expect(res.status).toBe(404);
  });
});

describe("PATCH /v1/viajes/{tripId} with stops being added", () => {
  it("still refuses to drop a day that has a stop added through the stop routes", async () => {
    const ctx = await started();
    await ctx.add("A", 4);
    const res = await ctx.call("PATCH", ctx.base, ctx.token, { endDate: "2026-10-16" });
    expect(res.status).toBe(409);
    expect((await errorBody(res)).error.details).toEqual({ days: [4] });
  });
});
