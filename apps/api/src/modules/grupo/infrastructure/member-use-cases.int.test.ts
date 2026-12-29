import type { DomainError } from "@app/shared";
import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { createDb } from "../../../platform/db.js";
import { createEventBus } from "../../../platform/events.js";
import { InMemoryTripRepository, type Trip } from "../../viajes/index.js";
import { handleAccountDeleted } from "../application/account-deleted.js";
import { TEST_ID_PREFIX } from "../application/group-repository.contract.js";
import type { GroupRepository } from "../application/group-repository.js";
import { leaveTrip, type MemberDeps } from "../application/member-use-cases.js";
import { createTripMembership } from "../application/membership.js";
import type { GroupEvent } from "../domain/events.js";
import type { Participant } from "../domain/participant.js";
import { DrizzleGroupRepository } from "./drizzle-group-repository.js";
import { invitations, participants } from "./schema.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL es obligatoria para test:int");

// Dos conexiones, como dos peticiones en Workers: cada una con su cliente.
const conn = createDb(databaseUrl);
const connB = createDb(databaseUrl);
const NOW = new Date("2026-12-22T10:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;
const trips = new InMemoryTripRepository();
const repo = new DrizzleGroupRepository(conn.db);

// Ids con el prefijo de pruebas: la base se comparte y solo se borra esto.
let counter = 0;
const newId = () => `${TEST_ID_PREFIX}${String(900_000 + ++counter).padStart(12, "0")}`;

type Barrier = () => Promise<void>;

/** Deja pasar a todos cuando han llegado `n`: las dos peticiones ya han leído antes de escribir. */
function barrier(n = 2): Barrier {
  let arrived = 0;
  let release = () => {};
  const all = new Promise<void>((resolve) => {
    release = resolve;
  });
  return async () => {
    arrived += 1;
    if (arrived >= n) release();
    await all;
  };
}

/**
 * El repositorio con sus escrituras de participantes detenidas en `wait`, también dentro de las
 * transacciones: así la carrera entre leer y escribir ocurre siempre.
 */
function gateWrites(base: GroupRepository, wait: Barrier): GroupRepository {
  const gated = Object.create(base) as GroupRepository;
  gated.updateParticipant = async (p) => {
    await wait();
    await base.updateParticipant(p);
  };
  gated.markParticipantLeft = async (id, now, roles) => {
    await wait();
    return await base.markParticipantLeft(id, now, roles);
  };
  gated.withTransaction = (fn) => base.withTransaction((tx) => fn(gateWrites(tx, wait)));
  return gated;
}

function deps(
  db: ReturnType<typeof createDb>["db"] = conn.db,
  wait?: Barrier,
  published: GroupEvent[] = [],
): MemberDeps {
  const plain = new DrizzleGroupRepository(db);
  const groupRepo = wait ? gateWrites(plain, wait) : plain;
  const profileName = () => Promise.resolve("Alguien");
  const now = () => NOW;
  const events = createEventBus();
  for (const type of ["grupo.MemberLeft", "grupo.OrganizerChanged"] as const) {
    events.subscribe<GroupEvent>(type, (e) => {
      published.push(e);
      return Promise.resolve();
    });
  }
  return {
    repo: groupRepo,
    trips,
    membership: createTripMembership({ repo: plain, profileName, newId, now }),
    events,
    newId,
    now,
  };
}

/** Solo un organizador activo, y nadie que salió figura como organizador salvo `formerOrganizer`. */
async function expectSoundOrganizer(tripId: string, formerOrganizerId: string) {
  const rows = await conn.db
    .select()
    .from(participants)
    .where(sql`${participants.tripId} = ${tripId}`);
  const active = rows.filter((p) => p.leftAt === null && p.role === "organizer");
  expect(active).toHaveLength(1);
  const departed = rows.filter(
    (p) => p.leftAt !== null && p.role === "organizer" && p.id !== formerOrganizerId,
  );
  expect(departed).toEqual([]);
}

async function tripWith(...people: Array<Partial<Participant>>) {
  const tripId = newId();
  const trip: Trip = {
    id: tripId,
    ownerProfileId: newId(),
    name: "Japón",
    destination: { name: "Kioto", address: null, lat: 35, lng: 135, source: "search", ref: null },
    timeZone: "Asia/Tokyo",
    currency: "EUR",
    startDate: "2026-10-14",
    endDate: "2026-10-17",
    archivedAt: null,
    sourcePlan: null,
    createdAt: NOW,
    updatedAt: NOW,
  };
  await trips.insert(trip);
  const rows: Participant[] = [];
  for (const overrides of people) {
    const p: Participant = {
      id: newId(),
      tripId,
      profileId: newId(),
      displayName: "Alguien",
      contact: null,
      role: "traveler",
      claimedFromName: null,
      joinedAt: NOW,
      leftAt: null,
      ...overrides,
    };
    await repo.insertParticipant(p);
    rows.push(p);
  }
  return { tripId, rows };
}

afterAll(async () => {
  try {
    const like = `${TEST_ID_PREFIX}%`;
    await conn.db.delete(participants).where(sql`${participants.tripId}::text like ${like}`);
    await conn.db.delete(invitations).where(sql`${invitations.tripId}::text like ${like}`);
  } finally {
    await Promise.all([conn.close(), connB.close()]);
  }
});

describe("handing over the organizer role on Postgres", () => {
  it("leaveTrip hands over and leaves in one transaction, respecting the single organizer index", async () => {
    const { tripId, rows } = await tripWith({ role: "organizer" }, { role: "viewer" });
    const [ana, vera] = rows as [Participant, Participant];
    await leaveTrip(deps(), ana.profileId ?? "", tripId, vera.id);
    expect(await repo.findParticipant(ana.id)).toMatchObject({ leftAt: NOW });
    expect(await repo.findParticipant(vera.id)).toMatchObject({ role: "organizer", leftAt: null });
  });

  it("handleAccountDeleted gives the role to the earliest active account member (Foco 5)", async () => {
    const { tripId, rows } = await tripWith(
      { role: "organizer", displayName: "Ana" },
      { joinedAt: new Date(NOW.getTime() - 3 * DAY), leftAt: new Date(NOW.getTime() - DAY) },
      { profileId: null, role: "guest", joinedAt: new Date(NOW.getTime() - 2 * DAY) },
      { joinedAt: new Date(NOW.getTime() + 2 * DAY) },
      { joinedAt: new Date(NOW.getTime() + DAY) },
    );
    const ana = rows[0] as Participant;
    const tom = rows[4] as Participant;
    const deleted: string[] = [];
    await handleAccountDeleted(
      {
        repo,
        trips,
        events: createEventBus(),
        deleteTrip: (id) => {
          deleted.push(id);
          return Promise.resolve();
        },
        ownedTripIds: () => Promise.resolve([]),
        now: () => NOW,
      },
      ana.profileId ?? "",
    );
    expect(deleted).toEqual([]);
    expect(await repo.findParticipant(tom.id)).toMatchObject({ role: "organizer", leftAt: null });
    expect(await repo.findParticipant(ana.id)).toMatchObject({
      leftAt: NOW,
      displayName: "Antiguo miembro",
      contact: null,
    });
    const organizers = (await repo.listActiveParticipants(tripId)).filter(
      (p) => p.role === "organizer",
    );
    expect(organizers.map((p) => p.id)).toEqual([tom.id]);
  });
});

describe("concurrent leaves on Postgres", () => {
  it("a double tap on Salir of a traveler leaves once and publishes MemberLeft once", async () => {
    const { tripId, rows } = await tripWith({ role: "organizer" }, { role: "traveler" });
    const tom = rows[1] as Participant;
    const gate = barrier();
    const published: GroupEvent[] = [];
    const results = await Promise.allSettled([
      leaveTrip(deps(conn.db, gate, published), tom.profileId ?? "", tripId),
      leaveTrip(deps(connB.db, gate, published), tom.profileId ?? "", tripId),
    ]);
    // La segunda puede llegar cuando ya no es miembro (404); nunca un 500 ni un segundo aviso.
    for (const r of results) {
      if (r.status === "rejected") expect(r.reason).toMatchObject({ status: 404 });
    }
    expect(published.map((e) => e.type)).toEqual(["grupo.MemberLeft"]);
    expect((await repo.findParticipant(tom.id))?.leftAt).toEqual(NOW);
  });

  it("a double tap of the organizer naming different successors hands over once, without a 500", async () => {
    const { tripId, rows } = await tripWith(
      { role: "organizer" },
      { role: "traveler" },
      { role: "viewer" },
    );
    const [ana, tom, vera] = rows as [Participant, Participant, Participant];
    const gate = barrier();
    const published: GroupEvent[] = [];
    const results = await Promise.allSettled([
      leaveTrip(deps(conn.db, gate, published), ana.profileId ?? "", tripId, tom.id),
      leaveTrip(deps(connB.db, gate, published), ana.profileId ?? "", tripId, vera.id),
    ]);
    for (const r of results) {
      if (r.status === "rejected") expect(r.reason).toMatchObject({ status: 409 });
    }
    expect(published.map((e) => e.type)).toEqual(["grupo.OrganizerChanged", "grupo.MemberLeft"]);
    await expectSoundOrganizer(tripId, ana.id);
  });

  it("the chosen successor leaving at the same time never leaves the trip without an organizer", async () => {
    for (let round = 0; round < 5; round++) {
      const { tripId, rows } = await tripWith(
        { role: "organizer" },
        { role: "traveler" },
        { role: "viewer" },
      );
      const [ana, tom] = rows as [Participant, Participant];
      const gate = barrier();
      const results = await Promise.allSettled([
        leaveTrip(deps(conn.db, gate), ana.profileId ?? "", tripId, tom.id),
        leaveTrip(deps(connB.db, gate), tom.profileId ?? "", tripId),
      ]);
      // Uno de los dos puede recibir un 403 (el sucesor ya salió) o un 409, nunca un 500.
      for (const r of results) {
        if (r.status === "rejected") expect([403, 409]).toContain((r.reason as DomainError).status);
      }
      await expectSoundOrganizer(tripId, ana.id);
      const tomNow = await repo.findParticipant(tom.id);
      if (tomNow?.leftAt !== null) expect(tomNow?.role).not.toBe("organizer");
      // Si a Tomás le dijeron que salió, salió: no vuelve como organizador.
      if (results[1].status === "fulfilled") expect(tomNow?.leftAt).not.toBeNull();
    }
  });
});
