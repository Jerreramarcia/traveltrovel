import { TripListSchema, TripSchema } from "@app/contracts";
import type { DomainEvent } from "@app/shared";
import { describe, expect, it, vi } from "vitest";
import type { EventBus } from "../../../platform/events.js";
import type { TripDeleted, TripPlanChanged } from "../index.js";
import { errorBody, KYOTO, setup, TRIP } from "./trip-test-app.js";

const STOP = { place: { ...KYOTO, name: "Fushimi Inari" }, dayNumber: 1 };

/** Un viaje de Ana (organizadora) con Tomás (`traveler`), Vera (`viewer`) y una parada. */
async function sharedTrip() {
  const ctx = setup();
  const ana = await ctx.person("ana@example.test", "Ana");
  const tom = await ctx.person("tom@example.test", "Tomás");
  const vera = await ctx.person("vera@example.test", "Vera");
  const created = await ctx.call("POST", "/v1/viajes", ana.token, TRIP);
  const trip = TripSchema.parse(await created.json());
  type Role = Parameters<typeof ctx.groupRepository.insertParticipant>[0]["role"];
  const join = async (profileId: string | null, role: Role, leftAt: Date | null = null) => {
    await ctx.groupRepository.insertParticipant({
      id: crypto.randomUUID(),
      tripId: trip.id,
      profileId,
      displayName: "Alguien",
      contact: null,
      claimedFromName: null,
      role,
      joinedAt: new Date(ctx.clock.now),
      leftAt,
    });
  };
  await join(tom.profileId, "traveler");
  await join(vera.profileId, "viewer");
  const withStop = TripSchema.parse(
    await (await ctx.call("POST", `/v1/viajes/${trip.id}/paradas`, ana.token, STOP)).json(),
  );
  const stopId = withStop.days[0]?.stops[0]?.id ?? "";
  return { ...ctx, ana, tom, vera, trip, stopId, join, base: `/v1/viajes/${trip.id}` };
}

/** Recoge los eventos de `viajes` publicados en el bus. */
function collect(ctx: { events: EventBus }) {
  const seen: DomainEvent[] = [];
  for (const type of ["viajes.TripPlanChanged", "viajes.TripDeleted"]) {
    ctx.events.subscribe<DomainEvent>(type, (e) => {
      seen.push(e);
      return Promise.resolve();
    });
  }
  return seen;
}

describe("access by role", () => {
  it("answers 403 FORBIDDEN to a viewer on every write route and changes nothing", async () => {
    const { call, vera, ana, base, stopId } = await sharedTrip();
    const routes: Array<[string, string, unknown?]> = [
      ["PATCH", base, { name: "Otro" }],
      ["POST", `${base}/paradas`, STOP],
      ["PATCH", `${base}/paradas/${stopId}`, { notes: "x" }],
      ["DELETE", `${base}/paradas/${stopId}`],
      ["POST", `${base}/paradas/${stopId}/mover`, { dayNumber: 2, index: 0 }],
      ["POST", `${base}/archivar`],
      ["POST", `${base}/reabrir`],
      ["DELETE", base],
    ];
    for (const [method, path, body] of routes) {
      const res = await call(method, path, vera.token, body);
      expect(res.status, `${method} ${path}`).toBe(403);
      expect((await errorBody(res)).error.code).toBe("FORBIDDEN");
    }
    const after = TripSchema.parse(await (await call("GET", base, ana.token)).json());
    expect(after).toMatchObject({ name: "Japón", archived: false, stopCount: 1 });
    expect(after.days[0]?.stops[0]?.notes).toBeNull();
  });

  it("answers 403 to a viewer re-posting a stop id the trip already has", async () => {
    const { call, vera, base, stopId } = await sharedTrip();
    const res = await call("POST", `${base}/paradas`, vera.token, { ...STOP, id: stopId });
    expect(res.status).toBe(403);
    expect((await errorBody(res)).error.code).toBe("FORBIDDEN");
  });

  it("answers 404 to a non member re-posting a stop id of the trip", async () => {
    const { call, person, base, stopId } = await sharedTrip();
    const luis = await person("luis@example.test", "Luis");
    const res = await call("POST", `${base}/paradas`, luis.token, { ...STOP, id: stopId });
    expect(res.status).toBe(404);
  });

  it("lets a traveler add a stop but not archive", async () => {
    const { call, tom, base } = await sharedTrip();
    const added = await call("POST", `${base}/paradas`, tom.token, STOP);
    expect(added.status).toBe(201);
    expect(TripSchema.parse(await added.json())).toMatchObject({
      stopCount: 2,
      myRole: "traveler",
    });
    const archived = await call("POST", `${base}/archivar`, tom.token);
    expect(archived.status).toBe(403);
    expect((await errorBody(archived)).error.code).toBe("FORBIDDEN");
  });

  it("answers 404 to someone unrelated to the trip, as if it did not exist", async () => {
    const { call, person, base } = await sharedTrip();
    const luis = await person("luis@example.test", "Luis");
    const res = await call("GET", base, luis.token);
    expect(res.status).toBe(404);
    expect((await errorBody(res)).error.code).toBe("NOT_FOUND");
  });

  it("answers 404 to someone who left the trip", async () => {
    const { call, person, join, base } = await sharedTrip();
    const luis = await person("luis@example.test", "Luis");
    await join(luis.profileId, "traveler", new Date());
    expect((await call("GET", base, luis.token)).status).toBe(404);
  });

  it("lets a spender read the trip but answers 403 on every plan write", async () => {
    const { call, person, join, base, stopId } = await sharedTrip();
    const gus = await person("gus@example.test", "Gus");
    await join(gus.profileId, "spender");
    const read = await call("GET", base, gus.token);
    expect(read.status).toBe(200);
    expect(TripSchema.parse(await read.json())).toMatchObject({ myRole: "spender" });
    const routes: Array<[string, string, unknown?]> = [
      ["PATCH", base, { name: "Otro" }],
      ["POST", `${base}/paradas`, STOP],
      ["PATCH", `${base}/paradas/${stopId}`, { notes: "x" }],
      ["DELETE", `${base}/paradas/${stopId}`],
      ["POST", `${base}/archivar`],
      ["DELETE", base],
    ];
    for (const [method, path, body] of routes) {
      const res = await call(method, path, gus.token, body);
      expect(res.status, `${method} ${path}`).toBe(403);
      expect((await errorBody(res)).error.code).toBe("FORBIDDEN");
    }
  });

  it("lets a viewer read the trip, with myRole viewer", async () => {
    const { call, vera, base } = await sharedTrip();
    const res = await call("GET", base, vera.token);
    expect(res.status).toBe(200);
    expect(TripSchema.parse(await res.json())).toMatchObject({ myRole: "viewer", stopCount: 1 });
  });
});

describe("GET /v1/viajes with roles", () => {
  it("includes a shared trip in the viewer's list with myRole viewer", async () => {
    const { call, vera, ana, trip } = await sharedTrip();
    const list = TripListSchema.parse(await (await call("GET", "/v1/viajes", vera.token)).json());
    expect(list.trips.map((t) => [t.id, t.myRole])).toEqual([[trip.id, "viewer"]]);
    const mine = TripListSchema.parse(await (await call("GET", "/v1/viajes", ana.token)).json());
    expect(mine.trips.map((t) => [t.id, t.myRole])).toEqual([[trip.id, "organizer"]]);
  });

  it("leaves out the trips the person left", async () => {
    const { call, person, join } = await sharedTrip();
    const luis = await person("luis@example.test", "Luis");
    await join(luis.profileId, "traveler", new Date());
    const list = TripListSchema.parse(await (await call("GET", "/v1/viajes", luis.token)).json());
    expect(list.trips).toEqual([]);
  });
});

describe("creating a trip makes its author the organizer", () => {
  it("leaves the author as organizer", async () => {
    const { call, person, groupRepository } = setup();
    const ana = await person("ana@example.test", "Ana");
    const res = await call("POST", "/v1/viajes", ana.token, TRIP);
    const trip = TripSchema.parse(await res.json());
    expect(trip.myRole).toBe("organizer");
    const organizer = await groupRepository.findParticipantByProfile(trip.id, ana.profileId);
    expect(organizer).toMatchObject({ role: "organizer", leftAt: null, displayName: "Ana" });
  });

  it("a retry with the same id after ensureOrganizer failed returns the trip with its organizer", async () => {
    const { call, person, groupRepository } = setup();
    const ana = await person("ana@example.test", "Ana");
    const id = crypto.randomUUID();
    vi.spyOn(groupRepository, "insertParticipant").mockRejectedValueOnce(new Error("caída"));
    const first = await call("POST", "/v1/viajes", ana.token, { ...TRIP, id });
    expect(first.status).toBe(500);

    const again = await call("POST", "/v1/viajes", ana.token, { ...TRIP, id });
    expect(again.status).toBe(200);
    expect(TripSchema.parse(await again.json())).toMatchObject({ id, myRole: "organizer" });
    expect(await groupRepository.findParticipantByProfile(id, ana.profileId)).toMatchObject({
      role: "organizer",
    });
    expect((await call("GET", `/v1/viajes/${id}`, ana.token)).status).toBe(200);
  });
});

describe("viajes events", () => {
  it("TripDeleted carries the active members from before the deletion", async () => {
    const ctx = await sharedTrip();
    const { call, ana, tom, vera, join, base, trip } = ctx;
    const luis = await ctx.person("luis@example.test", "Luis");
    await join(luis.profileId, "traveler", new Date());
    await join(null, "guest");
    const seen = collect(ctx);

    expect((await call("DELETE", base, ana.token)).status).toBe(204);

    expect(seen).toHaveLength(1);
    const event = seen[0] as TripDeleted;
    expect(event).toMatchObject({
      type: "viajes.TripDeleted",
      tripId: trip.id,
      tripName: "Japón",
      actorProfileId: ana.profileId,
    });
    expect([...event.recipientProfileIds].sort()).toEqual(
      [ana.profileId, tom.profileId, vera.profileId].sort(),
    );
  });

  it("publishes TripPlanChanged once per addStop", async () => {
    const ctx = await sharedTrip();
    const seen = collect(ctx);
    const id = crypto.randomUUID();
    await ctx.call("POST", `${ctx.base}/paradas`, ctx.tom.token, { ...STOP, id });
    expect(seen).toEqual([
      {
        type: "viajes.TripPlanChanged",
        occurredAt: expect.any(Date) as Date,
        tripId: ctx.trip.id,
        tripName: "Japón",
        actorProfileId: ctx.tom.profileId,
      },
    ]);
    // Un reintento con el mismo id no cambia nada: no hay otro aviso.
    await ctx.call("POST", `${ctx.base}/paradas`, ctx.tom.token, { ...STOP, id });
    expect(seen).toHaveLength(1);
  });

  it("publishes TripPlanChanged after updateTrip, updateStop, moveStopTo and deleteStop", async () => {
    const ctx = await sharedTrip();
    const { call, ana, base, stopId } = ctx;
    const seen = collect(ctx);
    await call("PATCH", base, ana.token, { name: "Japón 2027" });
    await call("PATCH", `${base}/paradas/${stopId}`, ana.token, { notes: "Temprano" });
    await call("POST", `${base}/paradas/${stopId}/mover`, ana.token, { dayNumber: 2, index: 0 });
    await call("DELETE", `${base}/paradas/${stopId}`, ana.token);
    expect(seen.map((e) => [e.type, (e as TripPlanChanged).tripName])).toEqual([
      ["viajes.TripPlanChanged", "Japón 2027"],
      ["viajes.TripPlanChanged", "Japón 2027"],
      ["viajes.TripPlanChanged", "Japón 2027"],
      ["viajes.TripPlanChanged", "Japón 2027"],
    ]);
  });

  it("publishes nothing when the operation fails", async () => {
    const ctx = await sharedTrip();
    const { call, ana, vera, base, stopId } = ctx;
    const seen = collect(ctx);
    expect((await call("DELETE", base, vera.token)).status).toBe(403);
    expect((await call("POST", `${base}/paradas`, vera.token, STOP)).status).toBe(403);
    const badDay = await call("POST", `${base}/paradas`, ana.token, { ...STOP, dayNumber: 9 });
    expect(badDay.status).toBe(400);
    const badMove = await call("POST", `${base}/paradas/${stopId}/mover`, ana.token, {
      dayNumber: 9,
      index: 0,
    });
    expect(badMove.status).toBe(400);
    expect(seen).toEqual([]);
  });
});
