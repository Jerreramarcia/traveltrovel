import { afterEach, describe, expect, it } from "vitest";
import type { Invitation } from "../domain/invitation.js";
import type { Participant } from "../domain/participant.js";
import type { GroupRepository } from "./group-repository.js";

type Subject = {
  repo: GroupRepository;
  cleanup(): Promise<void>;
};

const NOW = new Date("2026-12-20T10:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;

/** Prefijo de los ids de la batería: la base real se comparte y solo se borra esto. */
export const TEST_ID_PREFIX = "00000000-0000-7000-8000-";

let counter = 0;
/** Ids únicos por llamada: la base real se comparte entre tests. */
const nextId = () => `${TEST_ID_PREFIX}${String(++counter).padStart(12, "0")}`;
/** Token de 22 caracteres, único por llamada. */
const nextToken = () => `tt${String(++counter).padStart(20, "0")}`;

function newParticipant(overrides: Partial<Participant> = {}): Participant {
  return {
    id: nextId(),
    tripId: nextId(),
    profileId: nextId(),
    displayName: "Ana",
    contact: null,
    role: "traveler",
    claimedFromName: null,
    joinedAt: NOW,
    leftAt: null,
    ...overrides,
  };
}

function newInvitation(overrides: Partial<Invitation> = {}): Invitation {
  return {
    id: nextId(),
    tripId: nextId(),
    kind: "personal",
    role: "traveler",
    inviteeName: "Luis",
    token: nextToken(),
    createdBy: nextId(),
    createdAt: NOW,
    expiresAt: new Date(NOW.getTime() + 7 * DAY),
    revokedAt: null,
    usedAt: null,
    declinedAt: null,
    ...overrides,
  };
}

/** Batería que debe pasar todo adaptador de GroupRepository. */
export function describeGroupRepositoryContract(
  name: string,
  makeSubject: () => Promise<Subject>,
): void {
  describe(`GroupRepository (${name})`, () => {
    const subjects: Subject[] = [];
    const create = async () => {
      const s = await makeSubject();
      subjects.push(s);
      return s;
    };
    afterEach(async () => {
      await Promise.all(subjects.splice(0).map((s) => s.cleanup()));
    });

    describe("participants", () => {
      it("inserts a participant and reads it back by id and by profile", async () => {
        const { repo } = await create();
        const p = newParticipant({ contact: "ana@example.com" });
        await repo.insertParticipant(p);
        expect(await repo.findParticipant(p.id)).toEqual(p);
        expect(await repo.findParticipantByProfile(p.tripId, p.profileId ?? "")).toEqual(p);
        expect(await repo.findParticipant(nextId())).toBeNull();
        expect(await repo.findParticipantByProfile(p.tripId, nextId())).toBeNull();
      });

      it("rejects a second participant with the same (tripId, profileId)", async () => {
        const { repo } = await create();
        const p = newParticipant();
        await repo.insertParticipant(p);
        await expect(
          repo.insertParticipant(newParticipant({ tripId: p.tripId, profileId: p.profileId })),
        ).rejects.toThrow();
      });

      it("still rejects the same (tripId, profileId) after the person left", async () => {
        const { repo } = await create();
        const p = newParticipant({ leftAt: NOW });
        await repo.insertParticipant(p);
        expect(await repo.findParticipantByProfile(p.tripId, p.profileId ?? "")).toEqual(p);
        await expect(
          repo.insertParticipant(newParticipant({ tripId: p.tripId, profileId: p.profileId })),
        ).rejects.toThrow();
      });

      it("allows several people without account in the same trip", async () => {
        const { repo } = await create();
        const tripId = nextId();
        await repo.insertParticipant(newParticipant({ tripId, profileId: null, role: "guest" }));
        await repo.insertParticipant(newParticipant({ tripId, profileId: null, role: "guest" }));
        expect(await repo.listActiveParticipants(tripId)).toHaveLength(2);
      });

      it("rejects a second active organizer in the same trip", async () => {
        const { repo } = await create();
        const tripId = nextId();
        await repo.insertParticipant(newParticipant({ tripId, role: "organizer" }));
        await expect(
          repo.insertParticipant(newParticipant({ tripId, role: "organizer" })),
        ).rejects.toThrow();
        await expect(
          repo.insertParticipant(newParticipant({ tripId, role: "organizer", leftAt: null })),
        ).rejects.toThrow();
      });

      it("allows an organizer who left plus an active one", async () => {
        const { repo } = await create();
        const tripId = nextId();
        await repo.insertParticipant(newParticipant({ tripId, role: "organizer", leftAt: NOW }));
        await repo.insertParticipant(newParticipant({ tripId, role: "organizer" }));
        expect(await repo.listActiveParticipants(tripId)).toHaveLength(1);
      });

      it("updateParticipant rejects making a second active organizer", async () => {
        const { repo } = await create();
        const tripId = nextId();
        await repo.insertParticipant(newParticipant({ tripId, role: "organizer" }));
        const other = newParticipant({ tripId });
        await repo.insertParticipant(other);
        await expect(repo.updateParticipant({ ...other, role: "organizer" })).rejects.toThrow();
        expect((await repo.findParticipant(other.id))?.role).toBe("traveler");
      });

      it("updateParticipant replaces the fields", async () => {
        const { repo } = await create();
        const p = newParticipant();
        await repo.insertParticipant(p);
        const changed: Participant = { ...p, role: "viewer", leftAt: NOW, displayName: "Ana M." };
        await repo.updateParticipant(changed);
        expect(await repo.findParticipant(p.id)).toEqual(changed);
      });

      it("updateParticipant rejects a participant that does not exist", async () => {
        const { repo } = await create();
        const ghost = newParticipant();
        await expect(repo.updateParticipant(ghost)).rejects.toThrow();
        expect(await repo.findParticipant(ghost.id)).toBeNull();
      });

      it("listActiveParticipants skips who left and sorts by joinedAt", async () => {
        const { repo } = await create();
        const tripId = nextId();
        const late = newParticipant({ tripId, joinedAt: new Date(NOW.getTime() + DAY) });
        const early = newParticipant({ tripId, joinedAt: NOW });
        const gone = newParticipant({ tripId, leftAt: NOW });
        await repo.insertParticipant(late);
        await repo.insertParticipant(gone);
        await repo.insertParticipant(early);
        expect((await repo.listActiveParticipants(tripId)).map((p) => p.id)).toEqual([
          early.id,
          late.id,
        ]);
      });

      it("listActiveParticipationsOf returns only the active ones of that profile", async () => {
        const { repo } = await create();
        const profileId = nextId();
        const a = newParticipant({ profileId });
        const b = newParticipant({ profileId });
        await repo.insertParticipant(a);
        await repo.insertParticipant(b);
        await repo.insertParticipant(newParticipant({ profileId, leftAt: NOW }));
        await repo.insertParticipant(newParticipant());
        const ids = (await repo.listActiveParticipationsOf(profileId)).map((p) => p.id);
        expect(ids.sort()).toEqual([a.id, b.id].sort());
      });

      it("listParticipationsOf returns every participation of that profile, also the left ones", async () => {
        const { repo } = await create();
        const profileId = nextId();
        const active = newParticipant({ profileId });
        const gone = newParticipant({ profileId, leftAt: NOW });
        await repo.insertParticipant(active);
        await repo.insertParticipant(gone);
        await repo.insertParticipant(newParticipant());
        const ids = (await repo.listParticipationsOf(profileId)).map((p) => p.id);
        expect(ids.sort()).toEqual([active.id, gone.id].sort());
      });

      it("markParticipantLeft leaves only an active participant with one of those roles, once", async () => {
        const { repo } = await create();
        const p = newParticipant({ role: "traveler" });
        await repo.insertParticipant(p);
        expect(await repo.markParticipantLeft(p.id, NOW, ["organizer"])).toBe(false);
        expect((await repo.findParticipant(p.id))?.leftAt).toBeNull();
        expect(await repo.markParticipantLeft(p.id, NOW, ["traveler", "viewer"])).toBe(true);
        expect((await repo.findParticipant(p.id))?.leftAt).toEqual(NOW);
        const later = new Date(NOW.getTime() + DAY);
        expect(await repo.markParticipantLeft(p.id, later, ["traveler"])).toBe(false);
        expect((await repo.findParticipant(p.id))?.leftAt).toEqual(NOW);
        expect(await repo.markParticipantLeft(nextId(), NOW, ["traveler"])).toBe(false);
      });

      it("updateParticipantRole changes only an active participant with one of those roles", async () => {
        const { repo } = await create();
        const tripId = nextId();
        const tom = newParticipant({ tripId, role: "traveler" });
        const gone = newParticipant({ tripId, role: "traveler", leftAt: NOW });
        await repo.insertParticipant(tom);
        await repo.insertParticipant(gone);
        expect(await repo.updateParticipantRole(tom.id, "viewer", ["traveler", "viewer"])).toBe(
          true,
        );
        expect((await repo.findParticipant(tom.id))?.role).toBe("viewer");
        expect(await repo.updateParticipantRole(tom.id, "traveler", ["guest"])).toBe(false);
        // Quien salió no vuelve, ni siquiera como organizador.
        expect(await repo.updateParticipantRole(gone.id, "organizer", ["traveler"])).toBe(false);
        expect(await repo.findParticipant(gone.id)).toMatchObject({
          role: "traveler",
          leftAt: NOW,
        });
        expect(await repo.updateParticipantRole(nextId(), "viewer", ["traveler"])).toBe(false);
      });

      it("updateParticipantRole rejects naming a second active organizer", async () => {
        const { repo } = await create();
        const tripId = nextId();
        await repo.insertParticipant(newParticipant({ tripId, role: "organizer" }));
        const tom = newParticipant({ tripId, role: "traveler" });
        await repo.insertParticipant(tom);
        await expect(
          repo.updateParticipantRole(tom.id, "organizer", ["traveler"]),
        ).rejects.toThrow();
        expect((await repo.findParticipant(tom.id))?.role).toBe("traveler");
      });

      it("anonymizeParticipant replaces the name and drops the contact", async () => {
        const { repo } = await create();
        const p = newParticipant({ contact: "ana@example.com", leftAt: NOW });
        await repo.insertParticipant(p);
        await repo.anonymizeParticipant(p.id, "Antiguo miembro");
        expect(await repo.findParticipant(p.id)).toEqual({
          ...p,
          displayName: "Antiguo miembro",
          contact: null,
        });
      });

      it("hasParticipants counts also who left", async () => {
        const { repo } = await create();
        const tripId = nextId();
        expect(await repo.hasParticipants(tripId)).toBe(false);
        await repo.insertParticipant(newParticipant({ tripId, leftAt: NOW }));
        expect(await repo.hasParticipants(tripId)).toBe(true);
      });

      it("reactivateParticipant reactivates only who left, once", async () => {
        const { repo } = await create();
        const later = new Date(NOW.getTime() + DAY);
        const gone = newParticipant({ role: "traveler", leftAt: NOW });
        await repo.insertParticipant(gone);
        const changes = { role: "viewer", displayName: "Ana B.", now: later } as const;
        expect(await repo.reactivateParticipant(gone.id, changes)).toBe(true);
        expect(await repo.findParticipant(gone.id)).toEqual({
          ...gone,
          role: "viewer",
          displayName: "Ana B.",
          joinedAt: later,
          leftAt: null,
        });
        // Ya está activo: no se toca nada.
        const again = { role: "traveler", displayName: "Otra", now: NOW } as const;
        expect(await repo.reactivateParticipant(gone.id, again)).toBe(false);
        expect(await repo.findParticipant(gone.id)).toMatchObject({ role: "viewer" });
        expect(await repo.reactivateParticipant(nextId(), again)).toBe(false);
      });

      it("listParticipants returns everyone in the trip, also who left, by joinedAt", async () => {
        const { repo } = await create();
        const tripId = nextId();
        const later = new Date(NOW.getTime() + DAY);
        const b = newParticipant({ tripId, joinedAt: later });
        const gone = newParticipant({ tripId, leftAt: later });
        const g = newParticipant({ tripId, profileId: null, role: "guest", joinedAt: later });
        await repo.insertParticipant(b);
        await repo.insertParticipant(g);
        await repo.insertParticipant(gone);
        await repo.insertParticipant(newParticipant());
        const list = await repo.listParticipants(tripId);
        expect(list.map((p) => p.id).sort()).toEqual([b.id, g.id, gone.id].sort());
        expect(list[0]?.id).toBe(gone.id);
      });

      it("claimGuest takes a guest sheet for an account once, and keeps the id", async () => {
        const { repo } = await create();
        const guest = newParticipant({ profileId: null, role: "guest", displayName: "Pepa" });
        await repo.insertParticipant(guest);
        const account = nextId();
        const changes = {
          profileId: account,
          role: "spender",
          displayName: "Luis",
          claimedFromName: "Pepa",
        } as const;
        expect(await repo.claimGuest(guest.id, changes)).toBe(true);
        expect(await repo.findParticipant(guest.id)).toEqual({
          ...guest,
          profileId: account,
          role: "spender",
          displayName: "Luis",
          claimedFromName: "Pepa",
        });
        // Ya ocupada: no se toca nada.
        expect(await repo.claimGuest(guest.id, { ...changes, profileId: nextId() })).toBe(false);
        expect((await repo.findParticipant(guest.id))?.profileId).toBe(account);
      });

      it("claimGuest does not touch a member, a guest who left or an unknown id", async () => {
        const { repo } = await create();
        const member = newParticipant();
        const gone = newParticipant({ profileId: null, role: "guest", leftAt: NOW });
        await repo.insertParticipant(member);
        await repo.insertParticipant(gone);
        const changes = {
          profileId: nextId(),
          role: "viewer",
          displayName: "Luis",
          claimedFromName: "X",
        } as const;
        expect(await repo.claimGuest(member.id, changes)).toBe(false);
        expect(await repo.claimGuest(gone.id, changes)).toBe(false);
        expect(await repo.claimGuest(nextId(), changes)).toBe(false);
        expect(await repo.findParticipant(member.id)).toEqual(member);
        expect(await repo.findParticipant(gone.id)).toEqual(gone);
      });

      it("releaseClaim gives the guest sheet back once", async () => {
        const { repo } = await create();
        const guest = newParticipant({ profileId: null, role: "guest", displayName: "Pepa" });
        await repo.insertParticipant(guest);
        await repo.claimGuest(guest.id, {
          profileId: nextId(),
          role: "traveler",
          displayName: "Luis",
          claimedFromName: "Pepa",
        });
        expect(await repo.releaseClaim(guest.id)).toBe(true);
        expect(await repo.findParticipant(guest.id)).toEqual(guest);
        expect(await repo.releaseClaim(guest.id)).toBe(false);
        expect(await repo.releaseClaim(nextId())).toBe(false);
      });

      it("anonymizeParticipant also clears claimedFromName", async () => {
        const { repo } = await create();
        const p = newParticipant({ claimedFromName: "Pepa", contact: "a@b.c" });
        await repo.insertParticipant(p);
        await repo.anonymizeParticipant(p.id, "Antiguo miembro");
        expect(await repo.findParticipant(p.id)).toEqual({
          ...p,
          displayName: "Antiguo miembro",
          contact: null,
          claimedFromName: null,
        });
      });
    });

    describe("invitations", () => {
      it("inserts an invitation and reads it back by token and by id", async () => {
        const { repo } = await create();
        const inv = newInvitation();
        await repo.insertInvitation(inv);
        expect(await repo.findInvitationByToken(inv.token)).toEqual(inv);
        expect(await repo.findInvitationById(inv.id)).toEqual(inv);
        expect(await repo.findInvitationByToken(nextToken())).toBeNull();
        expect(await repo.findInvitationById(nextId())).toBeNull();
      });

      it("rejects a repeated token", async () => {
        const { repo } = await create();
        const inv = newInvitation();
        await repo.insertInvitation(inv);
        await expect(repo.insertInvitation(newInvitation({ token: inv.token }))).rejects.toThrow();
      });

      it("allows only one non-revoked general link per trip", async () => {
        const { repo } = await create();
        const tripId = nextId();
        const link = newInvitation({ tripId, kind: "link", inviteeName: null });
        await repo.insertInvitation(link);
        expect(await repo.findCurrentLink(tripId)).toEqual(link);
        await expect(
          repo.insertInvitation(newInvitation({ tripId, kind: "link", inviteeName: null })),
        ).rejects.toThrow();
        await repo.updateInvitation({ ...link, revokedAt: NOW });
        expect(await repo.findCurrentLink(tripId)).toBeNull();
        await repo.insertInvitation(newInvitation({ tripId, kind: "link", inviteeName: null }));
      });

      it("listPendingPersonal returns only valid personal invitations", async () => {
        const { repo } = await create();
        const tripId = nextId();
        const valid = newInvitation({ tripId });
        await repo.insertInvitation(valid);
        await repo.insertInvitation(newInvitation({ tripId, revokedAt: NOW }));
        await repo.insertInvitation(newInvitation({ tripId, usedAt: NOW }));
        await repo.insertInvitation(newInvitation({ tripId, declinedAt: NOW }));
        await repo.insertInvitation(newInvitation({ tripId, expiresAt: NOW }));
        await repo.insertInvitation(newInvitation({ tripId, kind: "link", inviteeName: null }));
        const later = new Date(NOW.getTime() + DAY);
        expect((await repo.listPendingPersonal(tripId, later)).map((i) => i.id)).toEqual([
          valid.id,
        ]);
      });

      it("updateInvitation replaces the fields", async () => {
        const { repo } = await create();
        const inv = newInvitation();
        await repo.insertInvitation(inv);
        const changed: Invitation = { ...inv, declinedAt: NOW, role: "viewer" };
        await repo.updateInvitation(changed);
        expect(await repo.findInvitationById(inv.id)).toEqual(changed);
      });

      it("updateInvitation rejects an invitation that does not exist", async () => {
        const { repo } = await create();
        const ghost = newInvitation();
        await expect(repo.updateInvitation(ghost)).rejects.toThrow();
        expect(await repo.findInvitationById(ghost.id)).toBeNull();
      });

      it("markInvitationUsed returns true once and false the second time", async () => {
        const { repo } = await create();
        const inv = newInvitation();
        await repo.insertInvitation(inv);
        const when = new Date(NOW.getTime() + 1000);
        expect(await repo.markInvitationUsed(inv.id, when)).toBe(true);
        expect(await repo.markInvitationUsed(inv.id, when)).toBe(false);
        expect((await repo.findInvitationById(inv.id))?.usedAt).toEqual(when);
      });

      it("markInvitationUsed returns false when revoked, declined or unknown", async () => {
        const { repo } = await create();
        const revoked = newInvitation({ revokedAt: NOW });
        const declined = newInvitation({ declinedAt: NOW });
        await repo.insertInvitation(revoked);
        await repo.insertInvitation(declined);
        expect(await repo.markInvitationUsed(revoked.id, NOW)).toBe(false);
        expect(await repo.markInvitationUsed(declined.id, NOW)).toBe(false);
        expect(await repo.markInvitationUsed(nextId(), NOW)).toBe(false);
        expect((await repo.findInvitationById(revoked.id))?.usedAt).toBeNull();
      });

      it("markInvitationDeclined returns true once and never after use, revocation or decline", async () => {
        const { repo } = await create();
        const inv = newInvitation();
        const used = newInvitation({ usedAt: NOW });
        const revoked = newInvitation({ revokedAt: NOW });
        await repo.insertInvitation(inv);
        await repo.insertInvitation(used);
        await repo.insertInvitation(revoked);
        const when = new Date(NOW.getTime() + 1000);
        expect(await repo.markInvitationDeclined(inv.id, when)).toBe(true);
        expect(await repo.markInvitationDeclined(inv.id, when)).toBe(false);
        expect(await repo.markInvitationUsed(inv.id, when)).toBe(false);
        expect(await repo.markInvitationDeclined(used.id, when)).toBe(false);
        expect(await repo.markInvitationDeclined(revoked.id, when)).toBe(false);
        expect(await repo.markInvitationDeclined(nextId(), when)).toBe(false);
        expect((await repo.findInvitationById(inv.id))?.declinedAt).toEqual(when);
        expect((await repo.findInvitationById(used.id))?.declinedAt).toBeNull();
      });

      it("revokeInvitationsCreatedBy revokes only that creator's open invitations", async () => {
        const { repo } = await create();
        const creator = nextId();
        const mine = newInvitation({ createdBy: creator });
        const alreadyRevoked = newInvitation({
          createdBy: creator,
          revokedAt: new Date(NOW.getTime() - 1000),
        });
        const other = newInvitation();
        await repo.insertInvitation(mine);
        await repo.insertInvitation(alreadyRevoked);
        await repo.insertInvitation(other);
        const when = new Date(NOW.getTime() + 1000);
        await repo.revokeInvitationsCreatedBy(creator, when);
        expect((await repo.findInvitationById(mine.id))?.revokedAt).toEqual(when);
        expect((await repo.findInvitationById(alreadyRevoked.id))?.revokedAt).toEqual(
          alreadyRevoked.revokedAt,
        );
        expect((await repo.findInvitationById(other.id))?.revokedAt).toBeNull();
      });

      it("listInvitationsCreatedBy returns every invitation that person created", async () => {
        const { repo } = await create();
        const creator = nextId();
        const open = newInvitation({ createdBy: creator });
        const revoked = newInvitation({ createdBy: creator, kind: "link", revokedAt: NOW });
        await repo.insertInvitation(open);
        await repo.insertInvitation(revoked);
        await repo.insertInvitation(newInvitation());
        const ids = (await repo.listInvitationsCreatedBy(creator)).map((i) => i.id);
        expect(ids.sort()).toEqual([open.id, revoked.id].sort());
      });
    });

    it("deleteTripData leaves the trip without rows and spares other trips", async () => {
      const { repo } = await create();
      const tripId = nextId();
      const p = newParticipant({ tripId });
      const inv = newInvitation({ tripId });
      const keptP = newParticipant();
      const keptInv = newInvitation({ tripId: keptP.tripId });
      await repo.insertParticipant(p);
      await repo.insertInvitation(inv);
      await repo.insertParticipant(keptP);
      await repo.insertInvitation(keptInv);
      await repo.deleteTripData(tripId);
      expect(await repo.findParticipant(p.id)).toBeNull();
      expect(await repo.findInvitationById(inv.id)).toBeNull();
      expect(await repo.listActiveParticipants(tripId)).toEqual([]);
      expect(await repo.findParticipant(keptP.id)).toEqual(keptP);
      expect(await repo.findInvitationById(keptInv.id)).toEqual(keptInv);
    });

    describe("withTransaction", () => {
      it("commits what fn did and returns its value", async () => {
        const { repo } = await create();
        const p = newParticipant();
        const result = await repo.withTransaction(async (tx) => {
          await tx.insertParticipant(p);
          return "done";
        });
        expect(result).toBe("done");
        expect(await repo.findParticipant(p.id)).toEqual(p);
      });

      it("leaves nothing behind when fn throws", async () => {
        const { repo } = await create();
        const p = newParticipant();
        await expect(
          repo.withTransaction(async (tx) => {
            await tx.insertParticipant(p);
            throw new Error("boom");
          }),
        ).rejects.toThrow("boom");
        expect(await repo.findParticipant(p.id)).toBeNull();
      });

      it("two concurrent transactions marking one invitation: one wins, the other rolls back alone", async () => {
        const { repo } = await create();
        const inv = newInvitation();
        await repo.insertInvitation(inv);
        const tripId = nextId();
        const attempt = (p: Participant) =>
          repo.withTransaction(async (tx) => {
            if (!(await tx.markInvitationUsed(inv.id, NOW))) throw new Error("used");
            await tx.insertParticipant(p);
          });
        const a = newParticipant({ tripId });
        const b = newParticipant({ tripId });
        const results = await Promise.allSettled([attempt(a), attempt(b)]);
        expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
        expect(await repo.listActiveParticipants(tripId)).toHaveLength(1);
        expect((await repo.findInvitationById(inv.id))?.usedAt).toEqual(NOW);
      });
    });
  });
}
