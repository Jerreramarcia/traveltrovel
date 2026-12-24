import { DomainError } from "@app/shared";
import { describe, expect, it } from "vitest";
import { createEventBus } from "../../platform/events.js";
import { InMemoryTripRepository, type Trip } from "../viajes/index.js";
import type { GroupEvent } from "./domain/events.js";
import type { Participant } from "./domain/participant.js";
import { createTripMembership } from "./application/membership.js";
import {
  acceptInvitation,
  cancelInvitation,
  createPersonalInvitation,
  declineInvitation,
  listInvitations,
  previewInvitation,
  regenerateLinkInvitation,
  upsertLinkInvitation,
  type InvitationDeps,
} from "./application/invitation-use-cases.js";
import { InMemoryGroupRepository } from "./infrastructure/in-memory-group-repository.js";

const START = Date.parse("2026-12-22T10:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;
const TRIP_ID = "00000000-0000-7000-8000-000000000001";
const ANA = "ana";
const TOM = "tom";
const LUIS = "luis";
const EVA = "eva";

const NAMES: Record<string, string> = {
  [ANA]: "Ana María",
  [TOM]: "Tomás",
  [LUIS]: "Luis",
  [EVA]: "Eva",
};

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

async function subject() {
  const clock = { now: START };
  const repo = new InMemoryGroupRepository();
  const trips = new InMemoryTripRepository();
  await trips.insert(TRIP);
  const events = createEventBus();
  const published: GroupEvent[] = [];
  for (const type of ["grupo.MemberJoined", "grupo.InvitationDeclined"] as const) {
    events.subscribe<GroupEvent>(type, (e) => {
      published.push(e);
      return Promise.resolve();
    });
  }
  let n = 0;
  let t = 0;
  const now = () => new Date(clock.now);
  const newId = () => `00000000-0000-7000-8000-${String(++n).padStart(12, "1")}`;
  const profileName = (profileId: string) => Promise.resolve(NAMES[profileId] ?? "");
  const deps: InvitationDeps = {
    repo,
    trips,
    membership: createTripMembership({ repo, profileName, newId, now }),
    profileName,
    events,
    newId,
    newToken: () => `tok${String(++t).padStart(19, "0")}`,
    now,
  };
  const join = async (overrides: Partial<Participant>) => {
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
  await join({ profileId: ANA, role: "organizer", displayName: "Ana María" });
  return { deps, repo, clock, published, join };
}

const expectError = async (promise: Promise<unknown>, status: number, code: string) => {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(DomainError);
  expect(error).toMatchObject({ status, code });
  return error as DomainError;
};

describe("invitation use cases", () => {
  describe("only the organizer", () => {
    it("a traveler gets 403 when creating the link or a personal invitation", async () => {
      const { deps, join } = await subject();
      await join({ profileId: TOM, role: "traveler" });
      await expectError(upsertLinkInvitation(deps, TOM, TRIP_ID, "traveler"), 403, "FORBIDDEN");
      await expectError(
        createPersonalInvitation(deps, TOM, TRIP_ID, { inviteeName: "Luis", role: "viewer" }),
        403,
        "FORBIDDEN",
      );
      await expectError(listInvitations(deps, TOM, TRIP_ID), 403, "FORBIDDEN");
    });

    it("a non member gets 404", async () => {
      const { deps } = await subject();
      await expectError(upsertLinkInvitation(deps, LUIS, TRIP_ID, "traveler"), 404, "NOT_FOUND");
    });
  });

  describe("general link", () => {
    it("creates it once and changes its role keeping the token", async () => {
      const { deps } = await subject();
      const first = await upsertLinkInvitation(deps, ANA, TRIP_ID, "traveler");
      expect(first).toMatchObject({ kind: "link", role: "traveler", inviteeName: null });
      expect(first.expiresAt.getTime()).toBe(START + 7 * DAY);
      const changed = await upsertLinkInvitation(deps, ANA, TRIP_ID, "viewer");
      expect(changed).toMatchObject({ id: first.id, token: first.token, role: "viewer" });
      expect((await listInvitations(deps, ANA, TRIP_ID)).link).toMatchObject({
        id: first.id,
        role: "viewer",
      });
    });

    it("replaces an expired link with a new token", async () => {
      const { deps, clock } = await subject();
      const first = await upsertLinkInvitation(deps, ANA, TRIP_ID, "traveler");
      clock.now += 7 * DAY;
      expect((await listInvitations(deps, ANA, TRIP_ID)).link).toBeNull();
      const second = await upsertLinkInvitation(deps, ANA, TRIP_ID, "traveler");
      expect(second.token).not.toBe(first.token);
      await expectError(previewInvitation(deps, first.token), 410, "INVITATION_EXPIRED");
    });

    it("regenerating revokes the old token: its preview is 410 and the new one is 200", async () => {
      const { deps } = await subject();
      const old = await upsertLinkInvitation(deps, ANA, TRIP_ID, "viewer");
      const fresh = await regenerateLinkInvitation(deps, ANA, TRIP_ID);
      expect(fresh.token).not.toBe(old.token);
      expect(fresh.role).toBe("viewer");
      await expectError(previewInvitation(deps, old.token), 410, "INVITATION_EXPIRED");
      expect(await previewInvitation(deps, fresh.token)).toMatchObject({ kind: "link" });
    });
  });

  describe("personal invitations", () => {
    it("lists the pending ones and cancels them", async () => {
      const { deps } = await subject();
      const inv = await createPersonalInvitation(deps, ANA, TRIP_ID, {
        inviteeName: "Luis",
        role: "viewer",
      });
      expect(inv).toMatchObject({ kind: "personal", role: "viewer", inviteeName: "Luis" });
      expect((await listInvitations(deps, ANA, TRIP_ID)).pending.map((i) => i.id)).toEqual([
        inv.id,
      ]);
      await cancelInvitation(deps, ANA, TRIP_ID, inv.id);
      expect((await listInvitations(deps, ANA, TRIP_ID)).pending).toEqual([]);
      await expectError(previewInvitation(deps, inv.token), 410, "INVITATION_EXPIRED");
    });

    it("cancelling an invitation of another trip is 404", async () => {
      const { deps, repo } = await subject();
      const inv = await createPersonalInvitation(deps, ANA, TRIP_ID, {
        inviteeName: "Luis",
        role: "viewer",
      });
      await repo.updateInvitation({ ...inv, tripId: "otro-viaje" });
      await expectError(cancelInvitation(deps, ANA, TRIP_ID, inv.id), 404, "NOT_FOUND");
    });
  });

  describe("preview", () => {
    it("an invented token is 404", async () => {
      const { deps } = await subject();
      await expectError(previewInvitation(deps, "A".repeat(22)), 404, "NOT_FOUND");
    });

    it("an expired invitation is 410 without trip data", async () => {
      const { deps, clock } = await subject();
      const inv = await upsertLinkInvitation(deps, ANA, TRIP_ID, "traveler");
      clock.now += 7 * DAY;
      const error = await expectError(
        previewInvitation(deps, inv.token),
        410,
        "INVITATION_EXPIRED",
      );
      expect(JSON.stringify({ message: error.message, details: error.details })).not.toContain(
        "Japón",
      );
      expect(error.details).toBeUndefined();
    });

    it("a valid invitation shows only the public data", async () => {
      const { deps, join } = await subject();
      await join({ profileId: TOM, role: "traveler" });
      await join({ profileId: null, role: "guest", displayName: "Abuela" });
      const inv = await createPersonalInvitation(deps, ANA, TRIP_ID, {
        inviteeName: "Luis",
        role: "viewer",
      });
      expect(await previewInvitation(deps, inv.token)).toEqual({
        trip: { name: "Japón", startDate: "2026-10-14", endDate: "2026-10-17" },
        inviterFirstName: "Ana",
        memberCount: 2,
        role: "viewer",
        kind: "personal",
      });
    });
  });

  describe("accept", () => {
    it("a general link adds a participant with its role and publishes MemberJoined", async () => {
      const { deps, repo, published } = await subject();
      const link = await upsertLinkInvitation(deps, ANA, TRIP_ID, "viewer");
      expect(await acceptInvitation(deps, LUIS, link.token)).toEqual({ tripId: TRIP_ID });
      expect(await repo.findParticipantByProfile(TRIP_ID, LUIS)).toMatchObject({
        role: "viewer",
        displayName: "Luis",
        leftAt: null,
      });
      expect(published).toEqual([
        expect.objectContaining({
          type: "grupo.MemberJoined",
          tripId: TRIP_ID,
          tripName: "Japón",
          actorProfileId: LUIS,
        }),
      ]);
      // El enlace general sigue valiendo para otros.
      expect(await acceptInvitation(deps, EVA, link.token)).toEqual({ tripId: TRIP_ID });
    });

    it("a personal invitation is marked used and a second profile gets 410", async () => {
      const { deps, repo } = await subject();
      const inv = await createPersonalInvitation(deps, ANA, TRIP_ID, {
        inviteeName: "Luis",
        role: "traveler",
      });
      await acceptInvitation(deps, LUIS, inv.token);
      expect((await repo.findInvitationById(inv.id))?.usedAt).not.toBeNull();
      await expectError(acceptInvitation(deps, EVA, inv.token), 410, "INVITATION_EXPIRED");
      expect(await repo.findParticipantByProfile(TRIP_ID, EVA)).toBeNull();
    });

    it("two parallel accepts of one personal invitation leave a single new participant", async () => {
      const { deps, repo, published } = await subject();
      const inv = await createPersonalInvitation(deps, ANA, TRIP_ID, {
        inviteeName: "Luis",
        role: "traveler",
      });
      const results = await Promise.allSettled([
        acceptInvitation(deps, LUIS, inv.token),
        acceptInvitation(deps, EVA, inv.token),
      ]);
      const ok = results.filter((r) => r.status === "fulfilled");
      const failed = results.filter((r) => r.status === "rejected");
      expect(ok).toHaveLength(1);
      expect(failed).toHaveLength(1);
      expect((failed[0] as PromiseRejectedResult).reason).toMatchObject({
        status: 410,
        code: "INVITATION_EXPIRED",
      });
      expect(await repo.listActiveParticipants(TRIP_ID)).toHaveLength(2);
      expect((await repo.findInvitationById(inv.id))?.usedAt).not.toBeNull();
      expect(published.filter((e) => e.type === "grupo.MemberJoined")).toHaveLength(1);
    });

    it("an active member accepting again gets the trip without duplicates or events", async () => {
      const { deps, repo, published, join } = await subject();
      await join({ profileId: TOM, role: "traveler" });
      const inv = await createPersonalInvitation(deps, ANA, TRIP_ID, {
        inviteeName: "Tomás",
        role: "viewer",
      });
      expect(await acceptInvitation(deps, TOM, inv.token)).toEqual({ tripId: TRIP_ID });
      expect(await acceptInvitation(deps, ANA, inv.token)).toEqual({ tripId: TRIP_ID });
      expect(await repo.listActiveParticipants(TRIP_ID)).toHaveLength(2);
      expect(await repo.findParticipantByProfile(TRIP_ID, TOM)).toMatchObject({
        role: "traveler",
      });
      expect((await repo.findInvitationById(inv.id))?.usedAt).toBeNull();
      expect(published).toEqual([]);
    });

    it("who left and accepts reactivates the same row with the invitation role", async () => {
      const { deps, repo, join, clock } = await subject();
      const gone = await join({
        profileId: TOM,
        role: "traveler",
        displayName: "Tomás",
        leftAt: new Date(START),
      });
      clock.now += DAY;
      const link = await upsertLinkInvitation(deps, ANA, TRIP_ID, "viewer");
      await acceptInvitation(deps, TOM, link.token);
      expect(await repo.findParticipantByProfile(TRIP_ID, TOM)).toMatchObject({
        id: gone.id,
        leftAt: null,
        role: "viewer",
        joinedAt: new Date(clock.now),
      });
    });

    it("an invented token is 404 and an expired one is 410", async () => {
      const { deps, clock } = await subject();
      await expectError(acceptInvitation(deps, LUIS, "B".repeat(22)), 404, "NOT_FOUND");
      const link = await upsertLinkInvitation(deps, ANA, TRIP_ID, "viewer");
      clock.now += 7 * DAY;
      await expectError(acceptInvitation(deps, LUIS, link.token), 410, "INVITATION_EXPIRED");
    });

    it("who left and is reactivated by another request meanwhile counts as already joined", async () => {
      const { deps, repo, published, join } = await subject();
      await join({ profileId: TOM, role: "traveler", leftAt: new Date(START) });
      const inv = await createPersonalInvitation(deps, ANA, TRIP_ID, {
        inviteeName: "Tomás",
        role: "viewer",
      });
      // La otra petición ya le reactivó: la actualización condicional no toca nada. La carrera
      // real la prueba el test de integración.
      repo.reactivateParticipant = () => Promise.resolve(false);
      expect(await acceptInvitation(deps, TOM, inv.token)).toEqual({ tripId: TRIP_ID });
      expect(published).toEqual([]);
      // No se unió con ella: la invitación personal sigue sin usar.
      expect((await repo.findInvitationById(inv.id))?.usedAt).toBeNull();
    });

    it("a failing recovery lookup does not hide the original error", async () => {
      const { deps, repo } = await subject();
      const link = await upsertLinkInvitation(deps, ANA, TRIP_ID, "viewer");
      const original = new Error("insert falló");
      let failed = false;
      repo.insertParticipant = () => {
        failed = true;
        return Promise.reject(original);
      };
      const find = repo.findInvitationByToken.bind(repo);
      repo.findInvitationByToken = (token) =>
        failed ? Promise.reject(new Error("lookup falló")) : find(token);
      await expect(acceptInvitation(deps, LUIS, link.token)).rejects.toBe(original);
    });
  });

  describe("retrying the general link", () => {
    it("retries once an error that is not a DomainError", async () => {
      const { deps, repo } = await subject();
      const find = repo.findCurrentLink.bind(repo);
      let calls = 0;
      repo.findCurrentLink = (tripId) => {
        calls += 1;
        return calls === 1 ? Promise.reject(new Error("choque")) : find(tripId);
      };
      expect(await upsertLinkInvitation(deps, ANA, TRIP_ID, "viewer")).toMatchObject({
        kind: "link",
      });
      expect(calls).toBe(2);
    });

    it("never retries a DomainError", async () => {
      const { deps, repo } = await subject();
      let calls = 0;
      repo.findCurrentLink = () => {
        calls += 1;
        return Promise.reject(new DomainError("CONFLICT", "x", 409));
      };
      await expectError(upsertLinkInvitation(deps, ANA, TRIP_ID, "viewer"), 409, "CONFLICT");
      await expectError(regenerateLinkInvitation(deps, ANA, TRIP_ID), 409, "CONFLICT");
      expect(calls).toBe(2);
    });
  });

  describe("decline", () => {
    it("a personal invitation gets declinedAt and notifies the organizer", async () => {
      const { deps, repo, published } = await subject();
      const inv = await createPersonalInvitation(deps, ANA, TRIP_ID, {
        inviteeName: "Luis",
        role: "viewer",
      });
      await declineInvitation(deps, inv.token);
      expect((await repo.findInvitationById(inv.id))?.declinedAt).toEqual(new Date(START));
      expect(published).toEqual([
        expect.objectContaining({
          type: "grupo.InvitationDeclined",
          tripId: TRIP_ID,
          tripName: "Japón",
          organizerProfileId: ANA,
          inviteeName: "Luis",
          actorProfileId: null,
        }),
      ]);
      await expectError(previewInvitation(deps, inv.token), 410, "INVITATION_EXPIRED");
      await expectError(declineInvitation(deps, inv.token), 410, "INVITATION_EXPIRED");
    });

    it("declining the general link changes nothing", async () => {
      const { deps, repo, published } = await subject();
      const link = await upsertLinkInvitation(deps, ANA, TRIP_ID, "viewer");
      const before = await repo.findInvitationById(link.id);
      await declineInvitation(deps, link.token);
      expect(await repo.findInvitationById(link.id)).toEqual(before);
      expect(published).toEqual([]);
      expect(await previewInvitation(deps, link.token)).toMatchObject({ kind: "link" });
    });

    it("an invented token is 404", async () => {
      const { deps } = await subject();
      await expectError(declineInvitation(deps, "C".repeat(22)), 404, "NOT_FOUND");
    });
  });
});
