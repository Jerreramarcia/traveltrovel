import { DomainError } from "@app/shared";
import { describe, expect, it } from "vitest";
import { createEventBus } from "../../platform/events.js";
import { InMemoryTripRepository, type Trip } from "../viajes/index.js";
import type { GroupEvent } from "./domain/events.js";
import type { Participant } from "./domain/participant.js";
import { createTripMembership } from "./application/membership.js";
import {
  acceptInvitation,
  listClaimableGuests,
  upsertLinkInvitation,
  type InvitationDeps,
} from "./application/invitation-use-cases.js";
import {
  changeRole,
  listTravelers,
  undoGuestClaim,
  type MemberDeps,
} from "./application/member-use-cases.js";
import { InMemoryGroupRepository } from "./infrastructure/in-memory-group-repository.js";

const START = Date.parse("2026-12-22T10:00:00.000Z");
const TRIP_ID = "00000000-0000-7000-8000-000000000001";
const OTHER_TRIP_ID = "00000000-0000-7000-8000-000000000002";
const ANA = "ana";
const TOM = "tom";
const LUIS = "luis";
const NAMES: Record<string, string> = { [ANA]: "Ana", [TOM]: "Tomás", [LUIS]: "Luis" };

const TRIP: Trip = {
  id: TRIP_ID,
  ownerProfileId: ANA,
  name: "Japón",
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

async function subject() {
  const clock = { now: START };
  const repo = new InMemoryGroupRepository();
  const trips = new InMemoryTripRepository();
  await trips.insert(TRIP);
  const events = createEventBus();
  const published: GroupEvent[] = [];
  for (const type of [
    "grupo.MemberJoined",
    "grupo.GuestClaimed",
    "grupo.GuestClaimUndone",
    "grupo.RoleChanged",
  ] as const) {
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
  const membership = createTripMembership({ repo, profileName, newId, now });
  const deps: InvitationDeps & MemberDeps = {
    repo,
    trips,
    membership,
    profileName,
    events,
    newId,
    newToken: () => `tok${String(++t).padStart(19, "0")}`,
    now,
  };
  const join = async (overrides: Partial<Participant>) => {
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
  await join({ profileId: ANA, role: "organizer", displayName: "Ana" });
  const guest = await join({ role: "guest", displayName: "Pepa", contact: "pepa@example.test" });
  return { deps, repo, clock, published, join, guest };
}

const expectError = async (promise: Promise<unknown>, status: number, code: string) => {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(DomainError);
  expect(error).toMatchObject({ status, code });
};

describe("claiming a guest on accept", () => {
  it("keeps the participantId of the guest and moves the account into it", async () => {
    const { deps, repo, guest, published } = await subject();
    const link = await upsertLinkInvitation(deps, ANA, TRIP_ID, "spender");
    await acceptInvitation(deps, LUIS, link.token, { claimGuestId: guest.id });

    expect(await repo.findParticipant(guest.id)).toMatchObject({
      id: guest.id,
      profileId: LUIS,
      role: "spender",
      displayName: "Luis",
      claimedFromName: "Pepa",
      leftAt: null,
    });
    expect(await repo.findParticipantByProfile(TRIP_ID, LUIS)).toMatchObject({ id: guest.id });
    expect(await repo.listActiveParticipants(TRIP_ID)).toHaveLength(2);
    expect(published).toEqual([
      expect.objectContaining({
        type: "grupo.GuestClaimed",
        tripId: TRIP_ID,
        tripName: "Japón",
        actorProfileId: LUIS,
        organizerProfileId: ANA,
        guestName: "Pepa",
        memberProfileId: LUIS,
      }),
    ]);
  });

  it("without claimGuestId nothing changes: a new participant and MemberJoined", async () => {
    const { deps, repo, guest, published } = await subject();
    const link = await upsertLinkInvitation(deps, ANA, TRIP_ID, "traveler");
    await acceptInvitation(deps, LUIS, link.token);
    expect(await repo.findParticipant(guest.id)).toMatchObject({ profileId: null, role: "guest" });
    expect(await repo.listActiveParticipants(TRIP_ID)).toHaveLength(3);
    expect(published.map((e) => e.type)).toEqual(["grupo.MemberJoined"]);
  });

  it("two parallel accepts with the same claimGuestId leave one claim and a 409", async () => {
    const { deps, repo, guest, published } = await subject();
    const link = await upsertLinkInvitation(deps, ANA, TRIP_ID, "traveler");
    const results = await Promise.allSettled([
      acceptInvitation(deps, LUIS, link.token, { claimGuestId: guest.id }),
      acceptInvitation(deps, TOM, link.token, { claimGuestId: guest.id }),
    ]);
    const failed = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(failed).toHaveLength(1);
    expect(failed[0]?.reason).toMatchObject({ status: 409, code: "GUEST_ALREADY_CLAIMED" });
    expect(published.filter((e) => e.type === "grupo.GuestClaimed")).toHaveLength(1);
    // La cuenta que perdió no queda dentro del viaje.
    const loser = failed[0] === results[0] ? LUIS : TOM;
    expect(await repo.findParticipantByProfile(TRIP_ID, loser)).toBeNull();
  });

  it("a sheet that is already claimed gives 409 GUEST_ALREADY_CLAIMED", async () => {
    const { deps, guest, repo } = await subject();
    const link = await upsertLinkInvitation(deps, ANA, TRIP_ID, "traveler");
    await acceptInvitation(deps, LUIS, link.token, { claimGuestId: guest.id });
    await expectError(
      acceptInvitation(deps, TOM, link.token, { claimGuestId: guest.id }),
      409,
      "GUEST_ALREADY_CLAIMED",
    );
    expect(await repo.findParticipantByProfile(TRIP_ID, TOM)).toBeNull();
  });

  it("answers 404 for a guest of another trip, one who left, or a member", async () => {
    const { deps, join, repo } = await subject();
    const link = await upsertLinkInvitation(deps, ANA, TRIP_ID, "traveler");
    const foreign = await join({ tripId: OTHER_TRIP_ID, role: "guest", displayName: "Otro" });
    const gone = await join({ role: "guest", displayName: "Se fue", leftAt: new Date(START) });
    const member = await join({ profileId: TOM, displayName: "Tomás" });
    for (const id of [foreign.id, gone.id, member.id, "00000000-0000-7000-8000-0000000000ff"]) {
      await expectError(
        acceptInvitation(deps, LUIS, link.token, { claimGuestId: id }),
        404,
        "NOT_FOUND",
      );
    }
    expect(await repo.findParticipantByProfile(TRIP_ID, LUIS)).toBeNull();
  });

  it("an account that already has a row ignores claimGuestId and reactivates its own", async () => {
    const { deps, join, repo, guest } = await subject();
    const mine = await join({
      profileId: LUIS,
      role: "viewer",
      displayName: "Luis",
      leftAt: new Date(START),
    });
    const link = await upsertLinkInvitation(deps, ANA, TRIP_ID, "traveler");
    await acceptInvitation(deps, LUIS, link.token, { claimGuestId: guest.id });
    expect(await repo.findParticipant(mine.id)).toMatchObject({ role: "traveler", leftAt: null });
    expect(await repo.findParticipant(guest.id)).toMatchObject({ profileId: null, role: "guest" });
  });
});

describe("listClaimableGuests", () => {
  it("lists the active guests of the trip, not the ones who left or the members", async () => {
    const { deps, join, guest } = await subject();
    await join({ role: "guest", displayName: "Se fue", leftAt: new Date(START) });
    await join({ profileId: TOM, displayName: "Tomás" });
    await join({ tripId: OTHER_TRIP_ID, role: "guest", displayName: "Otro" });
    const link = await upsertLinkInvitation(deps, ANA, TRIP_ID, "traveler");
    expect(await listClaimableGuests(deps, LUIS, link.token)).toEqual([
      { id: guest.id, displayName: "Pepa" },
    ]);
  });

  it("is empty when the account already has a row in the trip", async () => {
    const { deps, join } = await subject();
    await join({ profileId: LUIS, displayName: "Luis", leftAt: new Date(START) });
    const link = await upsertLinkInvitation(deps, ANA, TRIP_ID, "traveler");
    expect(await listClaimableGuests(deps, LUIS, link.token)).toEqual([]);
    expect(await listClaimableGuests(deps, TOM, link.token)).toHaveLength(1);
  });

  it("404 for an invented token and 410 for a revoked invitation", async () => {
    const { deps } = await subject();
    await expectError(listClaimableGuests(deps, LUIS, "x".repeat(22)), 404, "NOT_FOUND");
    const link = await upsertLinkInvitation(deps, ANA, TRIP_ID, "traveler");
    deps.now = () => new Date(START + 30 * 24 * 60 * 60 * 1000);
    await expectError(listClaimableGuests(deps, LUIS, link.token), 410, "INVITATION_EXPIRED");
  });
});

describe("undoGuestClaim", () => {
  async function claimed() {
    const ctx = await subject();
    const link = await upsertLinkInvitation(ctx.deps, ANA, TRIP_ID, "spender");
    await acceptInvitation(ctx.deps, LUIS, link.token, { claimGuestId: ctx.guest.id });
    return ctx;
  }

  it("gives the guest sheet back and creates a new row for the account", async () => {
    const { deps, repo, guest, clock } = await claimed();
    clock.now += 3_600_000;
    const view = await undoGuestClaim(deps, ANA, TRIP_ID, guest.id);
    expect(view).toMatchObject({ participantId: guest.id, name: "Pepa", role: "guest" });
    expect(await repo.findParticipant(guest.id)).toMatchObject({
      profileId: null,
      role: "guest",
      displayName: "Pepa",
      claimedFromName: null,
      leftAt: null,
    });
    const account = await repo.findParticipantByProfile(TRIP_ID, LUIS);
    expect(account).toMatchObject({
      role: "spender",
      displayName: "Luis",
      claimedFromName: null,
      joinedAt: new Date(clock.now),
      leftAt: null,
    });
    expect(account?.id).not.toBe(guest.id);
  });

  it("publishes GuestClaimUndone for the account, so its private data of the trip goes (not MemberLeft)", async () => {
    const { deps, published, guest } = await claimed();
    published.length = 0;
    await undoGuestClaim(deps, ANA, TRIP_ID, guest.id);
    expect(published).toMatchObject([
      { type: "grupo.GuestClaimUndone", tripId: TRIP_ID, memberProfileId: LUIS },
    ]);
  });

  it("publishes nothing when the undo is refused", async () => {
    const { deps, published, guest } = await claimed();
    await undoGuestClaim(deps, ANA, TRIP_ID, guest.id);
    published.length = 0;
    await expectError(undoGuestClaim(deps, ANA, TRIP_ID, guest.id), 404, "NOT_FOUND");
    expect(published).toEqual([]);
  });

  it("only the organizer can undo (403) and a non-member gets 404", async () => {
    const { deps, join, guest } = await claimed();
    await join({ profileId: TOM, displayName: "Tomás" });
    await expectError(undoGuestClaim(deps, TOM, TRIP_ID, guest.id), 403, "FORBIDDEN");
    await expectError(undoGuestClaim(deps, "intruder", TRIP_ID, guest.id), 404, "NOT_FOUND");
  });

  it("404 when the participant was never claimed, or is not of this trip", async () => {
    const { deps, guest, join } = await subject();
    await expectError(undoGuestClaim(deps, ANA, TRIP_ID, guest.id), 404, "NOT_FOUND");
    const foreign = await join({ tripId: OTHER_TRIP_ID, role: "guest", claimedFromName: "X" });
    await expectError(undoGuestClaim(deps, ANA, TRIP_ID, foreign.id), 404, "NOT_FOUND");
  });

  it("undoing twice at once leaves one new row and a 404", async () => {
    const { deps, repo, guest } = await claimed();
    const results = await Promise.allSettled([
      undoGuestClaim(deps, ANA, TRIP_ID, guest.id),
      undoGuestClaim(deps, ANA, TRIP_ID, guest.id),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await repo.listActiveParticipants(TRIP_ID)).toHaveLength(3);
  });

  it("works after the account was made organizer: the new row keeps that role", async () => {
    const { deps, repo, guest } = await claimed();
    await repo.markParticipantLeft(
      (await repo.findParticipantByProfile(TRIP_ID, ANA))?.id ?? "",
      new Date(START),
      ["organizer"],
    );
    await repo.updateParticipantRole(guest.id, "organizer", ["spender"]);
    // Sin organizador activo que lo deshaga: lo hace quien ahora organiza.
    await expectError(undoGuestClaim(deps, ANA, TRIP_ID, guest.id), 404, "NOT_FOUND");
    const view = await undoGuestClaim(deps, LUIS, TRIP_ID, guest.id);
    expect(view.role).toBe("guest");
    expect(await repo.findParticipantByProfile(TRIP_ID, LUIS)).toMatchObject({ role: "organizer" });
  });

  it("listTravelers shows claimedFromName to the organizer only", async () => {
    const { deps, guest } = await claimed();
    const asOrganizer = await listTravelers(deps, ANA, TRIP_ID);
    expect(asOrganizer.members.find((m) => m.participantId === guest.id)).toMatchObject({
      claimedFromName: "Pepa",
    });
    const asTraveler = await listTravelers(deps, LUIS, TRIP_ID);
    expect(asTraveler.members.find((m) => m.participantId === guest.id)).toMatchObject({
      claimedFromName: null,
    });
  });
});

describe("spender role", () => {
  it("changeRole to spender works and publishes RoleChanged", async () => {
    const { deps, join, published } = await subject();
    const tom = await join({ profileId: TOM, displayName: "Tomás" });
    const view = await changeRole(deps, ANA, TRIP_ID, tom.id, "spender");
    expect(view.role).toBe("spender");
    expect(await deps.membership.roleOf(TRIP_ID, TOM)).toBe("spender");
    expect(published).toEqual([expect.objectContaining({ role: "spender" })]);
  });
});
