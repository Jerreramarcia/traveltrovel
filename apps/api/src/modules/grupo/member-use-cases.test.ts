import { DomainError } from "@app/shared";
import { describe, expect, it } from "vitest";
import { createEventBus } from "../../platform/events.js";
import { InMemoryTripRepository, type Trip } from "../viajes/index.js";
import type { GroupEvent } from "./domain/events.js";
import type { Participant } from "./domain/participant.js";
import { createTripMembership } from "./application/membership.js";
import { createPersonalInvitation } from "./application/invitation-use-cases.js";
import {
  addGuest,
  changeRole,
  leaveTrip,
  listTravelers,
  removeGuest,
  type MemberDeps,
} from "./application/member-use-cases.js";
import { InMemoryGroupRepository } from "./infrastructure/in-memory-group-repository.js";

const START = Date.parse("2026-12-22T10:00:00.000Z");
const TRIP_ID = "00000000-0000-7000-8000-000000000001";
const ANA = "ana";
const TOM = "tom";
const VERA = "vera";
const LUIS = "luis";

const TRIP: Trip = {
  id: TRIP_ID,
  ownerProfileId: ANA,
  name: "Japón",
  destination: {
    name: "Kioto",
    address: null,
    lat: 35.0116,
    lng: 135.7681,
    source: "search",
    ref: null,
  },
  timeZone: "Asia/Tokyo",
  currency: "EUR",
  startDate: "2026-10-14",
  endDate: "2026-10-17",
  archivedAt: null,
  sourcePlan: null,
  createdAt: new Date(START),
  updatedAt: new Date(START),
};

const EVENT_TYPES = [
  "grupo.MemberLeft",
  "grupo.OrganizerChanged",
  "grupo.RoleChanged",
  "grupo.MemberJoined",
] as const;

async function subject() {
  const clock = { now: START };
  const repo = new InMemoryGroupRepository();
  const trips = new InMemoryTripRepository();
  await trips.insert(TRIP);
  const events = createEventBus();
  const published: GroupEvent[] = [];
  for (const type of EVENT_TYPES) {
    events.subscribe<GroupEvent>(type, (e) => {
      published.push(e);
      return Promise.resolve();
    });
  }
  let n = 0;
  let t = 0;
  const now = () => new Date(clock.now);
  const newId = () => `00000000-0000-7000-8000-${String(++n).padStart(12, "1")}`;
  const profileName = () => Promise.resolve("Alguien");
  const membership = createTripMembership({ repo, profileName, newId, now });
  const deps: MemberDeps = { repo, trips, membership, events, newId, now };
  const join = async (overrides: Partial<Participant>) => {
    // Cada uno entra un minuto después del anterior: el orden de `joinedAt` es el de llegada.
    clock.now += 60_000;
    const p: Participant = {
      id: newId(),
      tripId: TRIP_ID,
      profileId: null,
      displayName: "Alguien",
      contact: null,
      role: "traveler",
      claimedFromName: null,
      joinedAt: now(),
      leftAt: null,
      ...overrides,
    };
    await repo.insertParticipant(p);
    return p;
  };
  const ana = await join({ profileId: ANA, role: "organizer", displayName: "Ana" });
  const invitationDeps = {
    ...deps,
    profileName,
    newToken: () => `tok${String(++t).padStart(19, "0")}`,
  };
  return { deps, invitationDeps, repo, clock, published, join, ana };
}

const expectError = async (promise: Promise<unknown>, status: number, code: string) => {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(DomainError);
  expect(error).toMatchObject({ status, code });
};

describe("member use cases", () => {
  describe("listTravelers", () => {
    it("returns the active members with isMe, the guests and the pending personal invitations", async () => {
      const { deps, invitationDeps, join, ana } = await subject();
      const tom = await join({ profileId: TOM, displayName: "Tomás" });
      const pepa = await join({ role: "guest", displayName: "Pepa", contact: "pepa@example.com" });
      await join({ profileId: LUIS, displayName: "Luis", leftAt: new Date(START) });
      const inv = await createPersonalInvitation(invitationDeps, ANA, TRIP_ID, {
        inviteeName: "Eva",
        role: "viewer",
      });

      const list = await listTravelers(deps, ANA, TRIP_ID);
      expect(list.members).toEqual([
        {
          participantId: ana.id,
          name: "Ana",
          role: "organizer",
          isMe: true,
          contact: null,
          claimedFromName: null,
        },
        {
          participantId: tom.id,
          name: "Tomás",
          role: "traveler",
          isMe: false,
          contact: null,
          claimedFromName: null,
        },
        {
          participantId: pepa.id,
          name: "Pepa",
          role: "guest",
          isMe: false,
          contact: "pepa@example.com",
          claimedFromName: null,
        },
      ]);
      expect(list.pending).toEqual([
        { invitationId: inv.id, inviteeName: "Eva", role: "viewer", expiresAt: inv.expiresAt },
      ]);
    });

    it("hides the contact from everyone but the organizer; a viewer can list too", async () => {
      const { deps, join } = await subject();
      await join({ profileId: VERA, role: "viewer", displayName: "Vera" });
      await join({ role: "guest", displayName: "Pepa", contact: "pepa@example.com" });
      const list = await listTravelers(deps, VERA, TRIP_ID);
      expect(list.members.map((m) => m.contact)).toEqual([null, null, null]);
      expect(list.members.find((m) => m.isMe)).toMatchObject({ name: "Vera", role: "viewer" });
    });

    it("answers 404 to someone who is not an active member", async () => {
      const { deps } = await subject();
      await expectError(listTravelers(deps, LUIS, TRIP_ID), 404, "NOT_FOUND");
    });
  });

  describe("people without account", () => {
    it("addGuest creates a guest without profileId; removeGuest sets leftAt", async () => {
      const { deps, repo, clock } = await subject();
      const added = await addGuest(deps, ANA, TRIP_ID, {
        name: "Pepa",
        contact: "600 000 000",
      });
      expect(added).toMatchObject({ name: "Pepa", role: "guest", isMe: false });
      expect(await repo.findParticipant(added.participantId)).toMatchObject({
        tripId: TRIP_ID,
        profileId: null,
        displayName: "Pepa",
        contact: "600 000 000",
        role: "guest",
        leftAt: null,
      });

      clock.now += 1000;
      await removeGuest(deps, ANA, TRIP_ID, added.participantId);
      expect((await repo.findParticipant(added.participantId))?.leftAt).toEqual(
        new Date(clock.now),
      );
      expect((await listTravelers(deps, ANA, TRIP_ID)).members).toHaveLength(1);
    });

    it("addGuest without contact stores null", async () => {
      const { deps, repo } = await subject();
      const added = await addGuest(deps, ANA, TRIP_ID, { name: "Pepa" });
      expect((await repo.findParticipant(added.participantId))?.contact).toBeNull();
    });

    it("removeGuest on a member with account is 403", async () => {
      const { deps, join, repo } = await subject();
      const tom = await join({ profileId: TOM });
      await expectError(removeGuest(deps, ANA, TRIP_ID, tom.id), 403, "FORBIDDEN");
      expect((await repo.findParticipant(tom.id))?.leftAt).toBeNull();
    });

    it("removeGuest on a participant of another trip is 404", async () => {
      const { deps, join } = await subject();
      const other = await join({ tripId: "00000000-0000-7000-8000-000000000999", role: "guest" });
      await expectError(removeGuest(deps, ANA, TRIP_ID, other.id), 404, "NOT_FOUND");
    });

    it("a traveler gets 403 on addGuest and removeGuest", async () => {
      const { deps, join } = await subject();
      await join({ profileId: TOM, role: "traveler" });
      const pepa = await join({ role: "guest" });
      await expectError(addGuest(deps, TOM, TRIP_ID, { name: "Pepa" }), 403, "FORBIDDEN");
      await expectError(removeGuest(deps, TOM, TRIP_ID, pepa.id), 403, "FORBIDDEN");
    });
  });

  describe("changeRole", () => {
    it("moves a traveler to viewer and publishes RoleChanged with targetProfileId", async () => {
      const { deps, join, repo, published } = await subject();
      const tom = await join({ profileId: TOM, role: "traveler", displayName: "Tomás" });
      const changed = await changeRole(deps, ANA, TRIP_ID, tom.id, "viewer");
      expect(changed).toMatchObject({ participantId: tom.id, role: "viewer", name: "Tomás" });
      expect((await repo.findParticipant(tom.id))?.role).toBe("viewer");
      expect(published).toEqual([
        {
          type: "grupo.RoleChanged",
          occurredAt: new Date(START + 60_000 * 2),
          tripId: TRIP_ID,
          tripName: "Japón",
          actorProfileId: ANA,
          targetProfileId: TOM,
          role: "viewer",
        },
      ]);
    });

    it("the same role changes nothing and publishes nothing", async () => {
      const { deps, join, published } = await subject();
      const tom = await join({ profileId: TOM, role: "viewer" });
      await changeRole(deps, ANA, TRIP_ID, tom.id, "viewer");
      expect(published).toEqual([]);
    });

    it("on the organizer or on a guest it is 403", async () => {
      const { deps, join, ana } = await subject();
      const pepa = await join({ role: "guest" });
      await expectError(changeRole(deps, ANA, TRIP_ID, ana.id, "viewer"), 403, "FORBIDDEN");
      await expectError(changeRole(deps, ANA, TRIP_ID, pepa.id, "viewer"), 403, "FORBIDDEN");
    });

    it("only the organizer changes roles", async () => {
      const { deps, join } = await subject();
      await join({ profileId: TOM, role: "traveler" });
      const vera = await join({ profileId: VERA, role: "viewer" });
      await expectError(changeRole(deps, TOM, TRIP_ID, vera.id, "traveler"), 403, "FORBIDDEN");
    });

    it("on someone who left it is 404", async () => {
      const { deps, join } = await subject();
      const gone = await join({ profileId: TOM, leftAt: new Date(START) });
      await expectError(changeRole(deps, ANA, TRIP_ID, gone.id, "viewer"), 404, "NOT_FOUND");
    });
  });

  describe("leaveTrip", () => {
    it("a traveler leaves: leftAt, MemberLeft and the trip is no longer theirs", async () => {
      const { deps, join, repo, published, clock } = await subject();
      const tom = await join({ profileId: TOM, role: "traveler" });
      clock.now += 1000;
      await leaveTrip(deps, TOM, TRIP_ID);
      expect((await repo.findParticipant(tom.id))?.leftAt).toEqual(new Date(clock.now));
      expect(published).toEqual([
        {
          type: "grupo.MemberLeft",
          occurredAt: new Date(clock.now),
          tripId: TRIP_ID,
          tripName: "Japón",
          actorProfileId: TOM,
        },
      ]);
      expect(await deps.membership.roleOf(TRIP_ID, TOM)).toBeNull();
      await expectError(leaveTrip(deps, TOM, TRIP_ID), 404, "NOT_FOUND");
    });

    it("the organizer with another account member and no successor gets 409 ORGANIZER_MUST_TRANSFER", async () => {
      const { deps, join, repo, ana } = await subject();
      await join({ profileId: TOM });
      await expectError(leaveTrip(deps, ANA, TRIP_ID), 409, "ORGANIZER_MUST_TRANSFER");
      expect((await repo.findParticipant(ana.id))?.leftAt).toBeNull();
    });

    it("with a successor the role passes to them, the organizer leaves, OrganizerChanged then MemberLeft", async () => {
      const { deps, join, repo, published, ana, clock } = await subject();
      await join({ profileId: TOM, role: "traveler" });
      const vera = await join({ profileId: VERA, role: "viewer" });
      clock.now += 1000;
      await leaveTrip(deps, ANA, TRIP_ID, vera.id);
      expect(await repo.findParticipant(ana.id)).toMatchObject({ leftAt: new Date(clock.now) });
      expect(await repo.findParticipant(vera.id)).toMatchObject({
        role: "organizer",
        leftAt: null,
      });
      expect(published.map((e) => e.type)).toEqual(["grupo.OrganizerChanged", "grupo.MemberLeft"]);
      expect(published[0]).toMatchObject({ actorProfileId: ANA, newOrganizerProfileId: VERA });
      expect(published[1]).toMatchObject({ actorProfileId: ANA });
      expect(await deps.membership.roleOf(TRIP_ID, VERA)).toBe("organizer");
      expect(await deps.membership.roleOf(TRIP_ID, ANA)).toBeNull();
    });

    it("a spender can inherit the organizer role", async () => {
      const { deps, join, repo, ana, clock } = await subject();
      const vera = await join({ profileId: VERA, role: "spender" });
      clock.now += 1000;
      await leaveTrip(deps, ANA, TRIP_ID, vera.id);
      expect(await repo.findParticipant(ana.id)).toMatchObject({ leftAt: new Date(clock.now) });
      expect(await repo.findParticipant(vera.id)).toMatchObject({
        role: "organizer",
        leftAt: null,
      });
      expect(await deps.membership.roleOf(TRIP_ID, VERA)).toBe("organizer");
    });

    it("the organizer with only people without account gets 409 LAST_ACCOUNT_MEMBER (Foco 4)", async () => {
      const { deps, join, repo, ana } = await subject();
      const pepa = await join({ role: "guest" });
      await join({ profileId: TOM, leftAt: new Date(START) });
      await expectError(leaveTrip(deps, ANA, TRIP_ID), 409, "LAST_ACCOUNT_MEMBER");
      await expectError(leaveTrip(deps, ANA, TRIP_ID, pepa.id), 409, "LAST_ACCOUNT_MEMBER");
      expect((await repo.findParticipant(ana.id))?.leftAt).toBeNull();
    });

    it("a successor who is a guest, who left or is the organizer is 403; an unknown one is 404", async () => {
      const { deps, join, repo, published, ana } = await subject();
      await join({ profileId: TOM });
      const pepa = await join({ role: "guest" });
      const gone = await join({ profileId: LUIS, leftAt: new Date(START) });
      await expectError(leaveTrip(deps, ANA, TRIP_ID, pepa.id), 403, "FORBIDDEN");
      await expectError(leaveTrip(deps, ANA, TRIP_ID, gone.id), 403, "FORBIDDEN");
      await expectError(leaveTrip(deps, ANA, TRIP_ID, ana.id), 403, "FORBIDDEN");
      await expectError(
        leaveTrip(deps, ANA, TRIP_ID, "00000000-0000-7000-8000-000000000999"),
        404,
        "NOT_FOUND",
      );
      expect(await repo.findParticipant(ana.id)).toMatchObject({
        role: "organizer",
        leftAt: null,
      });
      expect(published).toEqual([]);
    });

    it("a double tap on Salir leaves once and publishes MemberLeft once", async () => {
      const { deps, join, published } = await subject();
      await join({ profileId: TOM, role: "traveler" });
      const results = await Promise.allSettled([
        leaveTrip(deps, TOM, TRIP_ID),
        leaveTrip(deps, TOM, TRIP_ID),
      ]);
      expect(results.filter((r) => r.status === "fulfilled").length).toBeGreaterThanOrEqual(1);
      expect(published.filter((e) => e.type === "grupo.MemberLeft")).toHaveLength(1);
    });

    it("a double tap of the organizer hands over once and publishes each event once", async () => {
      const { deps, join, published, repo } = await subject();
      const tom = await join({ profileId: TOM });
      const vera = await join({ profileId: VERA });
      await Promise.allSettled([
        leaveTrip(deps, ANA, TRIP_ID, tom.id),
        leaveTrip(deps, ANA, TRIP_ID, vera.id),
      ]);
      expect(published.map((e) => e.type)).toEqual(["grupo.OrganizerChanged", "grupo.MemberLeft"]);
      const organizers = (await repo.listActiveParticipants(TRIP_ID)).filter(
        (p) => p.role === "organizer",
      );
      expect(organizers).toHaveLength(1);
    });

    it("a successor who left meanwhile is never promoted: 409 and the organizer stays", async () => {
      const { deps, join, repo, published, ana } = await subject();
      const tom = await join({ profileId: TOM });
      // Tomás sale justo entre la lectura y la escritura: la actualización condicional no toca nada.
      repo.updateParticipantRole = () => Promise.resolve(false);
      await expectError(leaveTrip(deps, ANA, TRIP_ID, tom.id), 409, "ORGANIZER_MUST_TRANSFER");
      expect(await repo.findParticipant(ana.id)).toMatchObject({ role: "organizer", leftAt: null });
      expect(published).toEqual([]);
    });

    it("a clash with another active organizer is a 409, not a 500, and nothing changes", async () => {
      const { deps, join, repo, ana } = await subject();
      const tom = await join({ profileId: TOM });
      repo.updateParticipantRole = () => Promise.reject(new Error("duplicate key"));
      await expectError(leaveTrip(deps, ANA, TRIP_ID, tom.id), 409, "ORGANIZER_MUST_TRANSFER");
      expect((await repo.findParticipant(ana.id))?.leftAt).toBeNull();
    });

    it("who was just named organizer cannot leave as a traveler", async () => {
      const { deps, join, repo, ana, clock } = await subject();
      await repo.updateParticipant({ ...ana, leftAt: new Date(clock.now) });
      const tom = await join({ profileId: TOM, role: "organizer" });
      await join({ profileId: VERA, role: "viewer" });
      // El acceso aún le vio como `traveler`: le acababan de pasar el cargo.
      const roleOf = deps.membership.roleOf.bind(deps.membership);
      deps.membership.roleOf = async (tripId, profileId) =>
        profileId === TOM ? "traveler" : await roleOf(tripId, profileId);
      await expectError(leaveTrip(deps, TOM, TRIP_ID), 409, "ORGANIZER_MUST_TRANSFER");
      expect(await repo.findParticipant(tom.id)).toMatchObject({ role: "organizer", leftAt: null });
    });
  });

  describe("concurrent changes", () => {
    it("changeRole on someone who leaves meanwhile is 404 and never brings them back", async () => {
      const { deps, join, repo, published, clock } = await subject();
      const tom = await join({ profileId: TOM, role: "traveler" });
      const update = repo.updateParticipantRole.bind(repo);
      repo.updateParticipantRole = async (id, role, from) => {
        await repo.markParticipantLeft(tom.id, new Date(clock.now), ["traveler"]);
        return await update(id, role, from);
      };
      await expectError(changeRole(deps, ANA, TRIP_ID, tom.id, "viewer"), 404, "NOT_FOUND");
      expect(await repo.findParticipant(tom.id)).toMatchObject({
        role: "traveler",
        leftAt: new Date(clock.now),
      });
      expect(published).toEqual([]);
    });
  });
});
