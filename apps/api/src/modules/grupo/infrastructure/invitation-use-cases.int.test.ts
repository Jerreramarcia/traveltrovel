import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { createDb } from "../../../platform/db.js";
import { createEventBus } from "../../../platform/events.js";
import { InMemoryTripRepository, type Trip, type TripRepository } from "../../viajes/index.js";
import { TEST_ID_PREFIX } from "../application/group-repository.contract.js";
import {
  acceptInvitation,
  createPersonalInvitation,
  upsertLinkInvitation,
  type InvitationDeps,
} from "../application/invitation-use-cases.js";
import { createTripMembership } from "../application/membership.js";
import { DrizzleGroupRepository } from "./drizzle-group-repository.js";
import { invitations, participants } from "./schema.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL es obligatoria para test:int");

// Dos conexiones, como dos peticiones en Workers: cada una con su cliente (`max: 1`).
const connA = createDb(databaseUrl);
const connB = createDb(databaseUrl);
const NOW = new Date("2026-12-22T10:00:00.000Z");
const trips = new InMemoryTripRepository();

// Ids con el prefijo de pruebas: la base se comparte y solo se borra esto.
let counter = 0;
const newId = () => `${TEST_ID_PREFIX}${String(800_000 + ++counter).padStart(12, "0")}`;
let tokens = 0;
const newToken = () => `race${String(Date.now()).slice(-8)}${String(++tokens).padStart(10, "0")}`;

/**
 * Viajes cuyo `findById` espera a que lleguen `n` llamadas: así las dos aceptaciones han leído
 * la invitación (vigente) antes de que ninguna la marque, y la carrera ocurre siempre.
 */
function gatedTrips(n = 2): TripRepository {
  let arrived = 0;
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const gated = Object.create(trips) as TripRepository;
  gated.findById = async (id) => {
    arrived += 1;
    if (arrived >= n) release();
    await gate;
    return await trips.findById(id);
  };
  return gated;
}

function depsOn(db: ReturnType<typeof createDb>["db"], tripRepo: TripRepository = trips) {
  const repo = new DrizzleGroupRepository(db);
  const events = createEventBus();
  const joined: string[] = [];
  events.subscribe<{ type: "grupo.MemberJoined"; occurredAt: Date; actorProfileId: string }>(
    "grupo.MemberJoined",
    (e) => {
      joined.push(e.actorProfileId);
      return Promise.resolve();
    },
  );
  const profileName = () => Promise.resolve("Alguien");
  const deps: InvitationDeps = {
    repo,
    trips: tripRepo,
    membership: createTripMembership({ repo, profileName, newId, now: () => NOW }),
    profileName,
    events,
    newId,
    newToken,
    now: () => NOW,
  };
  return { deps, repo, joined };
}

async function tripWithOrganizer() {
  const tripId = newId();
  const organizer = newId();
  const trip: Trip = {
    id: tripId,
    ownerProfileId: organizer,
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
  await depsOn(connA.db).deps.membership.ensureOrganizer(tripId, organizer);
  return { tripId, organizer };
}

afterAll(async () => {
  try {
    const like = `${TEST_ID_PREFIX}%`;
    await connA.db.delete(participants).where(sql`${participants.tripId}::text like ${like}`);
    await connA.db.delete(invitations).where(sql`${invitations.tripId}::text like ${like}`);
  } finally {
    await Promise.all([connA.close(), connB.close()]);
  }
});

describe("acceptInvitation on Postgres", () => {
  it("two people accepting one personal invitation at once: one joins, the other gets 410", async () => {
    const { tripId, organizer } = await tripWithOrganizer();
    const gate = gatedTrips();
    const a = depsOn(connA.db, gate);
    const b = depsOn(connB.db, gate);
    const inv = await createPersonalInvitation(depsOn(connA.db).deps, organizer, tripId, {
      inviteeName: "Luis",
      role: "traveler",
    });
    const luis = newId();
    const eva = newId();
    const results = await Promise.allSettled([
      acceptInvitation(a.deps, luis, inv.token),
      acceptInvitation(b.deps, eva, inv.token),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const failed = results.find((r) => r.status === "rejected");
    expect(failed?.reason).toMatchObject({ status: 410, code: "INVITATION_EXPIRED" });
    const members = await a.repo.listActiveParticipants(tripId);
    expect(members).toHaveLength(2);
    expect([...a.joined, ...b.joined]).toHaveLength(1);
    expect((await a.repo.findInvitationById(inv.id))?.usedAt).toEqual(NOW);
  });

  it("the same person accepting the general link twice at once joins once, without error", async () => {
    const { tripId, organizer } = await tripWithOrganizer();
    const gate = gatedTrips();
    const a = depsOn(connA.db, gate);
    const b = depsOn(connB.db, gate);
    const link = await upsertLinkInvitation(depsOn(connA.db).deps, organizer, tripId, "viewer");
    const tom = newId();
    const results = await Promise.all([
      acceptInvitation(a.deps, tom, link.token),
      acceptInvitation(b.deps, tom, link.token),
    ]);
    expect(results).toEqual([{ tripId }, { tripId }]);
    expect(await a.repo.listActiveParticipants(tripId)).toHaveLength(2);
    expect([...a.joined, ...b.joined]).toEqual([tom]);
  });

  it("the same person accepting a personal invitation twice at once joins once, without error", async () => {
    const { tripId, organizer } = await tripWithOrganizer();
    const gate = gatedTrips();
    const a = depsOn(connA.db, gate);
    const b = depsOn(connB.db, gate);
    const inv = await createPersonalInvitation(depsOn(connA.db).deps, organizer, tripId, {
      inviteeName: "Tomás",
      role: "viewer",
    });
    const tom = newId();
    const results = await Promise.all([
      acceptInvitation(a.deps, tom, inv.token),
      acceptInvitation(b.deps, tom, inv.token),
    ]);
    expect(results).toEqual([{ tripId }, { tripId }]);
    expect(await a.repo.listActiveParticipants(tripId)).toHaveLength(2);
    expect([...a.joined, ...b.joined]).toEqual([tom]);
  });

  it("who left and accepts the general link twice at once is reactivated once, with one event", async () => {
    const { tripId, organizer } = await tripWithOrganizer();
    const tom = newId();
    const link = await upsertLinkInvitation(depsOn(connA.db).deps, organizer, tripId, "viewer");
    await acceptInvitation(depsOn(connA.db).deps, tom, link.token);
    const row = await depsOn(connA.db).repo.findParticipantByProfile(tripId, tom);
    if (!row) throw new Error("no entró");
    await depsOn(connA.db).repo.updateParticipant({ ...row, leftAt: NOW });

    const gate = gatedTrips();
    const a = depsOn(connA.db, gate);
    const b = depsOn(connB.db, gate);
    const results = await Promise.all([
      acceptInvitation(a.deps, tom, link.token),
      acceptInvitation(b.deps, tom, link.token),
    ]);
    expect(results).toEqual([{ tripId }, { tripId }]);
    expect(await a.repo.findParticipantByProfile(tripId, tom)).toMatchObject({
      id: row.id,
      leftAt: null,
    });
    expect([...a.joined, ...b.joined]).toEqual([tom]);
  });

  it("two accounts claiming one guest sheet at once: one claims it, the other gets 409", async () => {
    const { tripId, organizer } = await tripWithOrganizer();
    const gate = gatedTrips();
    const a = depsOn(connA.db, gate);
    const b = depsOn(connB.db, gate);
    const guest = {
      id: newId(),
      tripId,
      profileId: null,
      displayName: "Pepa",
      contact: null,
      role: "guest",
      claimedFromName: null,
      joinedAt: NOW,
      leftAt: null,
    } as const;
    await a.repo.insertParticipant(guest);
    const link = await upsertLinkInvitation(depsOn(connA.db).deps, organizer, tripId, "traveler");
    const luis = newId();
    const eva = newId();
    const results = await Promise.allSettled([
      acceptInvitation(a.deps, luis, link.token, { claimGuestId: guest.id }),
      acceptInvitation(b.deps, eva, link.token, { claimGuestId: guest.id }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const failed = results.find((r) => r.status === "rejected");
    expect(failed?.reason).toMatchObject({ status: 409, code: "GUEST_ALREADY_CLAIMED" });
    const claimed = await a.repo.findParticipant(guest.id);
    expect(claimed).toMatchObject({ claimedFromName: "Pepa" });
    expect([luis, eva]).toContain(claimed?.profileId);
    // Quien perdió no se queda dentro: la transacción entera se deshizo.
    const loser = claimed?.profileId === luis ? eva : luis;
    expect(await a.repo.findParticipantByProfile(tripId, loser)).toBeNull();
    expect(await a.repo.listActiveParticipants(tripId)).toHaveLength(2);
  });
});
