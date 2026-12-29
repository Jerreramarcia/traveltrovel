import { describe, expect, it } from "vitest";
import { createEventBus } from "../../platform/events.js";
import { InMemoryTripRepository, type Trip } from "../viajes/index.js";
import type { GroupEvent } from "./domain/events.js";
import type { Invitation } from "./domain/invitation.js";
import type { Participant } from "./domain/participant.js";
import {
  ANONYMOUS_MEMBER_NAME,
  handleAccountDeleted,
  type AccountDeletedDeps,
} from "./application/account-deleted.js";
import { InMemoryGroupRepository } from "./infrastructure/in-memory-group-repository.js";

const START = Date.parse("2026-12-22T10:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;
const ANA = "ana";
const TOM = "tom";
const VERA = "vera";
const LUIS = "luis";
const tripId = (n: number) => `00000000-0000-7000-8000-${String(n).padStart(12, "0")}`;

function trip(id: string, name: string): Trip {
  return {
    id,
    ownerProfileId: ANA,
    name,
    destination: { name: "Kioto", address: null, lat: 35, lng: 135, source: "search", ref: null },
    timeZone: "Asia/Tokyo",
    currency: "EUR",
    startDate: "2026-10-14",
    endDate: "2026-10-17",
    archivedAt: null,
    sourcePlan: null,
    createdAt: new Date(START),
    updatedAt: new Date(START),
  };
}

function subject() {
  const clock = { now: START };
  const repo = new InMemoryGroupRepository();
  const trips = new InMemoryTripRepository();
  const events = createEventBus();
  const published: GroupEvent[] = [];
  for (const type of ["grupo.OrganizerChanged", "grupo.MemberLeft"] as const) {
    events.subscribe<GroupEvent>(type, (e) => {
      published.push(e);
      return Promise.resolve();
    });
  }
  const deleted: string[] = [];
  const deps: AccountDeletedDeps = {
    repo,
    trips,
    events,
    deleteTrip: async (id) => {
      deleted.push(id);
      await trips.delete(id);
    },
    ownedTripIds: async (owner) => await trips.listIdsByOwner(owner),
    now: () => new Date(clock.now),
  };
  let n = 0;
  const join = async (overrides: Partial<Participant> & { tripId: string }) => {
    const p: Participant = {
      id: `00000000-0000-7000-8000-${String(++n).padStart(12, "1")}`,
      profileId: null,
      displayName: "Alguien",
      contact: null,
      role: "traveler",
      claimedFromName: null,
      joinedAt: new Date(START),
      leftAt: null,
      ...overrides,
    };
    await repo.insertParticipant(p);
    return p;
  };
  return { deps, repo, trips, clock, published, deleted, join };
}

describe("handleAccountDeleted", () => {
  it("hands the role to the active account member who joined first, skipping who left (Foco 5)", async () => {
    const { deps, repo, trips, published, join, clock } = subject();
    const id = tripId(1);
    await trips.insert(trip(id, "Japón"));
    const ana = await join({ tripId: id, profileId: ANA, role: "organizer", displayName: "Ana" });
    // Luis entró antes que nadie, pero salió; Pepa no tiene cuenta.
    await join({
      tripId: id,
      profileId: LUIS,
      joinedAt: new Date(START - 3 * DAY),
      leftAt: new Date(START - DAY),
    });
    await join({ tripId: id, role: "guest", joinedAt: new Date(START - 2 * DAY) });
    await join({
      tripId: id,
      profileId: VERA,
      role: "viewer",
      joinedAt: new Date(START + 2 * DAY),
    });
    const tom = await join({ tripId: id, profileId: TOM, joinedAt: new Date(START + DAY) });
    clock.now += 10 * DAY;

    await handleAccountDeleted(deps, ANA);

    expect(await repo.findParticipant(tom.id)).toMatchObject({ role: "organizer", leftAt: null });
    expect(await repo.findParticipant(ana.id)).toMatchObject({
      leftAt: new Date(clock.now),
      displayName: ANONYMOUS_MEMBER_NAME,
      contact: null,
    });
    expect(await repo.findParticipantByProfile(id, VERA)).toMatchObject({ role: "viewer" });
    expect(await trips.findById(id)).not.toBeNull();
    expect(published).toEqual([
      {
        type: "grupo.OrganizerChanged",
        occurredAt: new Date(clock.now),
        tripId: id,
        tripName: "Japón",
        actorProfileId: null,
        newOrganizerProfileId: TOM,
      },
    ]);
  });

  it("clears claimedFromName of every participation of the deleted account", async () => {
    const { deps, repo, trips, join } = subject();
    const id = tripId(1);
    await trips.insert(trip(id, "Japón"));
    await join({ tripId: id, profileId: ANA, role: "organizer" });
    const tom = await join({ tripId: id, profileId: TOM, claimedFromName: "Pepa" });
    await handleAccountDeleted(deps, TOM);
    expect(await repo.findParticipant(tom.id)).toMatchObject({
      displayName: ANONYMOUS_MEMBER_NAME,
      claimedFromName: null,
    });
  });

  it("deletes a trip where it was alone, or only with people without account, and its group data", async () => {
    const { deps, repo, trips, deleted, join } = subject();
    const solo = tripId(1);
    const withGuests = tripId(2);
    await trips.insert(trip(solo, "Solo"));
    await trips.insert(trip(withGuests, "Con Pepa"));
    await join({ tripId: solo, profileId: ANA, role: "organizer" });
    await join({ tripId: withGuests, profileId: ANA, role: "organizer" });
    await join({ tripId: withGuests, role: "guest" });
    await join({ tripId: withGuests, profileId: TOM, leftAt: new Date(START) });
    await repo.insertInvitation(invitation({ tripId: withGuests, createdBy: ANA }));

    await handleAccountDeleted(deps, ANA);

    expect(deleted.sort()).toEqual([solo, withGuests].sort());
    expect(await trips.findById(solo)).toBeNull();
    expect(await trips.findById(withGuests)).toBeNull();
    expect(await repo.listActiveParticipants(withGuests)).toEqual([]);
    expect(await repo.findParticipantByProfile(withGuests, TOM)).toBeNull();
    expect(await repo.findCurrentLink(withGuests)).toBeNull();
  });

  it("in trips it did not organize, its participation is left and anonymized", async () => {
    const { deps, repo, trips, deleted, published, join, clock } = subject();
    const id = tripId(1);
    const old = tripId(2);
    await trips.insert(trip(id, "Japón"));
    await trips.insert(trip(old, "Roma"));
    await join({ tripId: id, profileId: TOM, role: "organizer" });
    const mine = await join({
      tripId: id,
      profileId: ANA,
      displayName: "Ana",
      contact: "ana@example.com",
    });
    await join({ tripId: old, profileId: TOM, role: "organizer" });
    const before = new Date(START - DAY);
    const left = await join({ tripId: old, profileId: ANA, displayName: "Ana", leftAt: before });
    clock.now += DAY;

    await handleAccountDeleted(deps, ANA);

    expect(await repo.findParticipant(mine.id)).toMatchObject({
      leftAt: new Date(clock.now),
      displayName: ANONYMOUS_MEMBER_NAME,
      contact: null,
      role: "traveler",
    });
    // Quien ya había salido conserva su fecha de baja, pero también pierde el nombre.
    expect(await repo.findParticipant(left.id)).toMatchObject({
      leftAt: before,
      displayName: ANONYMOUS_MEMBER_NAME,
    });
    expect(deleted).toEqual([]);
    expect(published).toEqual([]);
  });

  it("revokes the open invitations it created", async () => {
    const { deps, repo, trips, join, clock } = subject();
    const id = tripId(1);
    await trips.insert(trip(id, "Japón"));
    await join({ tripId: id, profileId: TOM, role: "organizer" });
    await join({ tripId: id, profileId: ANA, role: "traveler" });
    const mine = invitation({ tripId: id, createdBy: ANA });
    const toms = invitation({ tripId: id, createdBy: TOM, kind: "personal" });
    await repo.insertInvitation(mine);
    await repo.insertInvitation(toms);
    clock.now += 1000;

    await handleAccountDeleted(deps, ANA);

    expect((await repo.findInvitationById(mine.id))?.revokedAt).toEqual(new Date(clock.now));
    expect((await repo.findInvitationById(toms.id))?.revokedAt).toBeNull();
  });

  it("keeps going with the other trips when one fails, and then throws", async () => {
    const { deps, repo, trips, join } = subject();
    const broken = tripId(1);
    const fine = tripId(2);
    await trips.insert(trip(broken, "Roto"));
    await trips.insert(trip(fine, "Bien"));
    const alone = await join({
      tripId: broken,
      profileId: ANA,
      role: "organizer",
      displayName: "Ana",
      contact: "ana@example.com",
    });
    await join({ tripId: fine, profileId: TOM, role: "organizer" });
    const mine = await join({ tripId: fine, profileId: ANA });
    const failing: AccountDeletedDeps = {
      ...deps,
      deleteTrip: () => Promise.reject(new TypeError("caída")),
    };

    // Solo el nombre de cada error: nada de la persona.
    await expect(handleAccountDeleted(failing, ANA)).rejects.toMatchObject({
      name: "AccountDeletionFailed",
      failures: ["TypeError"],
    });
    expect((await repo.findParticipant(mine.id))?.displayName).toBe(ANONYMOUS_MEMBER_NAME);
    // El viaje no se pudo borrar, pero su fila ya no guarda datos personales.
    expect(await repo.findParticipant(alone.id)).toMatchObject({
      displayName: ANONYMOUS_MEMBER_NAME,
      contact: null,
    });
  });

  it("also deletes the trips it created that have no group rows at all", async () => {
    const { deps, trips, deleted, join } = subject();
    const legacy = tripId(1);
    const shared = tripId(2);
    await trips.insert(trip(legacy, "Sin organizador"));
    await trips.insert(trip(shared, "Pasado a Tomás"));
    // Ana lo creó, pero ya no es miembro: no se toca.
    await join({ tripId: shared, profileId: TOM, role: "organizer" });
    await trips.insert({ ...trip(tripId(3), "De Tomás"), ownerProfileId: TOM });

    await handleAccountDeleted(deps, ANA);

    expect(deleted).toEqual([legacy]);
    expect(await trips.findById(legacy)).toBeNull();
    expect(await trips.findById(shared)).not.toBeNull();
    expect(await trips.findById(tripId(3))).not.toBeNull();
  });

  it("when the chosen successor leaves meanwhile it tries again and still hands over", async () => {
    const { deps, repo, trips, published, join } = subject();
    const id = tripId(1);
    await trips.insert(trip(id, "Japón"));
    const ana = await join({ tripId: id, profileId: ANA, role: "organizer" });
    const tom = await join({ tripId: id, profileId: TOM, joinedAt: new Date(START + DAY) });
    const update = repo.updateParticipantRole.bind(repo);
    let calls = 0;
    repo.updateParticipantRole = (pid, role, from) => {
      calls += 1;
      return calls === 1 ? Promise.resolve(false) : update(pid, role, from);
    };

    await handleAccountDeleted(deps, ANA);

    expect(await repo.findParticipant(tom.id)).toMatchObject({ role: "organizer", leftAt: null });
    expect((await repo.findParticipant(ana.id))?.leftAt).not.toBeNull();
    expect(published.filter((e) => e.type === "grupo.OrganizerChanged")).toHaveLength(1);
  });
});

let invitations = 0;
function invitation(overrides: Partial<Invitation> & { tripId: string; createdBy: string }) {
  invitations += 1;
  const created = new Date(START);
  const value: Invitation = {
    id: `00000000-0000-7000-8000-${String(invitations).padStart(12, "2")}`,
    kind: "link",
    role: "traveler",
    inviteeName: null,
    token: `tok${String(invitations).padStart(19, "0")}`,
    createdAt: created,
    expiresAt: new Date(created.getTime() + 7 * DAY),
    revokedAt: null,
    usedAt: null,
    declinedAt: null,
    ...overrides,
  };
  return value;
}
