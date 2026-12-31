import type {
  ListOwner,
  ListOwners,
  PlanCard,
  PlanSource,
  TripMembers,
} from "../application/ports.js";

export class FakeTripMembers implements TripMembers {
  private readonly members = new Set<string>();
  add(tripId: string, profileId: string): void {
    this.members.add(`${tripId}#${profileId}`);
  }
  remove(tripId: string, profileId: string): void {
    this.members.delete(`${tripId}#${profileId}`);
  }
  isMember(tripId: string, profileId: string): Promise<boolean> {
    return Promise.resolve(this.members.has(`${tripId}#${profileId}`));
  }
  tripIdsOf(profileId: string): Promise<string[]> {
    return Promise.resolve(
      [...this.members]
        .filter((m) => m.endsWith(`#${profileId}`))
        .map((m) => m.slice(0, m.indexOf("#"))),
    );
  }
}

/** Planes visibles por persona (`null`: sin sesión); `hideFrom` simula un plan que dejó de verse. */
export class FakePlanSource implements PlanSource {
  private readonly cards = new Map<string, PlanCard>();
  private readonly hidden = new Set<string>();
  add(card: PlanCard): void {
    this.cards.set(card.summary.id, card);
  }
  remove(planId: string): void {
    this.cards.delete(planId);
  }
  hideFrom(viewer: string | null, planId: string): void {
    this.hidden.add(`${viewer ?? "anónimo"}#${planId}`);
  }
  get(viewer: string | null, planId: string): Promise<PlanCard | null> {
    if (this.hidden.has(`${viewer ?? "anónimo"}#${planId}`)) return Promise.resolve(null);
    return Promise.resolve(this.cards.get(planId) ?? null);
  }
}

/** Dueñas de listas: `username` es `null` sin «Perfil público»; sin entrada, cuenta borrada. */
export class FakeListOwners implements ListOwners {
  private readonly owners = new Map<string, ListOwner>();
  set(profileId: string, owner: ListOwner | null): void {
    if (owner) this.owners.set(profileId, owner);
    else this.owners.delete(profileId);
  }
  of(profileId: string): Promise<ListOwner | null> {
    return Promise.resolve(this.owners.get(profileId) ?? null);
  }
}
