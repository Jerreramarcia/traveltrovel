import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { createDb } from "../../../platform/db.js";
import { createEventBus } from "../../../platform/events.js";
import { InMemoryTripRepository, type Trip } from "../../viajes/index.js";
import { handleAccountDeleted } from "../application/account-deleted.js";
import { TEST_ID_PREFIX } from "../application/group-repository.contract.js";
import { leaveTrip, type MemberDeps } from "../application/member-use-cases.js";
import { createTripMembership } from "../application/membership.js";
import type { Participant } from "../domain/participant.js";
import { DrizzleGroupRepository } from "./drizzle-group-repository.js";
import { invitations, participants } from "./schema.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL es obligatoria para test:int");

const conn = createDb(databaseUrl);
const NOW = new Date("2026-12-22T10:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;
const trips = new InMemoryTripRepository();
const repo = new DrizzleGroupRepository(conn.db);

// Ids con el prefijo de pruebas: la base se comparte y solo se borra esto.
let counter = 0;
const newId = () => `${TEST_ID_PREFIX}${String(900_000 + ++counter).padStart(12, "0")}`;

function deps(): MemberDeps {
  const profileName = () => Promise.resolve("Alguien");
  const now = () => NOW;
  return {
    repo,
    trips,
    membership: createTripMembership({ repo, profileName, newId, now }),
    events: createEventBus(),
    newId,
    now,
  };
}

async function tripWith(...people: Array<Partial<Participant>>) {
  const tripId = newId();
  const trip: Trip = {
    id: tripId,
    ownerProfileId: newId(),
    name: "Japón",
    destination: { name: "Kioto", address: null, lat: 35, lng: 135, source: "search", ref: null },
    timeZone: "Asia/Tokyo",
    startDate: "2026-10-14",
    endDate: "2026-10-17",
    archivedAt: null,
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
    await conn.close();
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
