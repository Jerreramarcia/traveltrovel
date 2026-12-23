import { describe, expect, it } from "vitest";
import type { Participant } from "./domain/participant.js";
import { InMemoryGroupRepository } from "./infrastructure/in-memory-group-repository.js";
import { createTripMembership } from "./application/membership.js";

const NOW = new Date("2026-12-22T10:00:00.000Z");
const TRIP = "trip-1";

function subject() {
  const repo = new InMemoryGroupRepository();
  let n = 0;
  const membership = createTripMembership({
    repo,
    profileName: (profileId) => Promise.resolve(`Nombre de ${profileId}`),
    newId: () => `p-${String(++n)}`,
    now: () => NOW,
  });
  const join = (overrides: Partial<Participant>) =>
    repo.insertParticipant({
      id: crypto.randomUUID(),
      tripId: TRIP,
      profileId: crypto.randomUUID(),
      displayName: "Alguien",
      contact: null,
      role: "traveler",
      claimedFromName: null,
      joinedAt: NOW,
      leftAt: null,
      ...overrides,
    });
  return { repo, membership, join };
}

describe("createTripMembership", () => {
  it("roleOf answers the role of an active member and null otherwise", async () => {
    const { membership, join } = subject();
    await join({ profileId: "ana", role: "organizer" });
    await join({ profileId: "vera", role: "viewer" });
    await join({ profileId: "gone", role: "traveler", leftAt: NOW });
    expect(await membership.roleOf(TRIP, "ana")).toBe("organizer");
    expect(await membership.roleOf(TRIP, "vera")).toBe("viewer");
    expect(await membership.roleOf(TRIP, "gone")).toBeNull();
    expect(await membership.roleOf(TRIP, "nadie")).toBeNull();
    expect(await membership.roleOf("otro-viaje", "ana")).toBeNull();
  });

  it("tripIdsOf lists only the active participations", async () => {
    const { membership, join } = subject();
    await join({ profileId: "ana" });
    await join({ profileId: "ana", tripId: "trip-2" });
    await join({ profileId: "ana", tripId: "trip-3", leftAt: NOW });
    expect((await membership.tripIdsOf("ana")).sort()).toEqual([TRIP, "trip-2"]);
    expect(await membership.tripIdsOf("nadie")).toEqual([]);
  });

  it("rolesOf maps the active trips to the role, skipping the ones the person left", async () => {
    const { membership, join } = subject();
    await join({ profileId: "ana", role: "organizer" });
    await join({ profileId: "ana", tripId: "trip-2", role: "viewer" });
    await join({ profileId: "ana", tripId: "trip-3", leftAt: NOW });
    await join({ profileId: "tom", tripId: "trip-4" });
    expect(await membership.rolesOf("ana")).toEqual(
      new Map([
        [TRIP, "organizer"],
        ["trip-2", "viewer"],
      ]),
    );
    expect(await membership.rolesOf("nadie")).toEqual(new Map());
  });

  it("activeMemberProfileIds skips who left and people without account", async () => {
    const { membership, join } = subject();
    await join({ profileId: "ana", role: "organizer" });
    await join({ profileId: "tom" });
    await join({ profileId: "gone", leftAt: NOW });
    await join({ profileId: null, role: "guest" });
    expect((await membership.activeMemberProfileIds(TRIP)).sort()).toEqual(["ana", "tom"]);
  });

  it("answers spender in roleOf and rolesOf", async () => {
    const { membership, join } = subject();
    await join({ profileId: "sam", role: "spender" });
    await join({ profileId: "sam", tripId: "trip-2", role: "spender" });
    expect(await membership.roleOf(TRIP, "sam")).toBe("spender");
    expect(await membership.rolesOf("sam")).toEqual(
      new Map([
        [TRIP, "spender"],
        ["trip-2", "spender"],
      ]),
    );
  });

  it("participantsOf lists everyone in the trip, also who left, by joinedAt", async () => {
    const { membership, join } = subject();
    const later = new Date(NOW.getTime() + 1000);
    await join({ profileId: "tom", displayName: "Tomás", joinedAt: later });
    await join({ profileId: "ana", displayName: "Ana", role: "organizer" });
    await join({ profileId: null, role: "guest", displayName: "Pepa", joinedAt: later });
    await join({ profileId: "gone", displayName: "Luis", leftAt: later });
    await join({ profileId: "other", tripId: "trip-2" });
    const list = await membership.participantsOf(TRIP);
    expect(list.map((p) => p.displayName).sort()).toEqual(["Ana", "Luis", "Pepa", "Tomás"]);
    expect(list.map((p) => p.joinedAt.getTime())).toEqual(
      [...list.map((p) => p.joinedAt.getTime())].sort((a, b) => a - b),
    );
    expect(list.find((p) => p.displayName === "Pepa")).toMatchObject({
      profileId: null,
      displayName: "Pepa",
      role: "guest",
      joinedAt: later,
      leftAt: null,
    });
    expect(list.find((p) => p.displayName === "Luis")?.leftAt).toEqual(later);
  });

  it("ensureOrganizer creates the organizer of a trip without participants", async () => {
    const { membership, repo } = subject();
    await membership.ensureOrganizer(TRIP, "ana");
    expect(await repo.listActiveParticipants(TRIP)).toEqual([
      {
        id: "p-1",
        tripId: TRIP,
        profileId: "ana",
        displayName: "Nombre de ana",
        contact: null,
        claimedFromName: null,
        role: "organizer",
        joinedAt: NOW,
        leftAt: null,
      },
    ]);
  });

  it("ensureOrganizer does nothing when the trip already has participants", async () => {
    const { membership, repo, join } = subject();
    await membership.ensureOrganizer(TRIP, "ana");
    await membership.ensureOrganizer(TRIP, "ana");
    expect(await repo.listActiveParticipants(TRIP)).toHaveLength(1);

    const other = subject();
    await other.join({ profileId: "bea", role: "organizer" });
    await other.membership.ensureOrganizer(TRIP, "ana");
    expect(await other.membership.roleOf(TRIP, "ana")).toBeNull();

    // Quien salió no vuelve como organizador.
    await join({ tripId: "trip-2", profileId: "ana", role: "organizer", leftAt: NOW });
    await join({ tripId: "trip-2", profileId: "bea", role: "organizer" });
    await membership.ensureOrganizer("trip-2", "ana");
    expect(await membership.roleOf("trip-2", "ana")).toBeNull();
  });

  it("two ensureOrganizer at once leave a single organizer", async () => {
    const { membership, repo } = subject();
    await Promise.all([
      membership.ensureOrganizer(TRIP, "ana"),
      membership.ensureOrganizer(TRIP, "ana"),
    ]);
    expect(await repo.listActiveParticipants(TRIP)).toHaveLength(1);
  });
});
