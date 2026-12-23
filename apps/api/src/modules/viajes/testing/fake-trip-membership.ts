import type { TripMembership, TripRole } from "../application/trip-membership.js";

/** Solo para los tests de `viajes`, que no pueden usar `grupo`: roles en memoria. */
export class FakeTripMembership implements TripMembership {
  private readonly roles = new Map<string, Map<string, TripRole>>();

  /** Da (o quita, con `null`) un rol activo a una persona. */
  set(tripId: string, profileId: string, role: TripRole | null): void {
    const members = this.roles.get(tripId) ?? new Map<string, TripRole>();
    if (role) members.set(profileId, role);
    else members.delete(profileId);
    this.roles.set(tripId, members);
  }

  roleOf(tripId: string, profileId: string): Promise<TripRole | null> {
    return Promise.resolve(this.roles.get(tripId)?.get(profileId) ?? null);
  }

  rolesOf(profileId: string): Promise<Map<string, TripRole>> {
    const roles = new Map<string, TripRole>();
    for (const [tripId, members] of this.roles) {
      const role = members.get(profileId);
      if (role) roles.set(tripId, role);
    }
    return Promise.resolve(roles);
  }

  tripIdsOf(profileId: string): Promise<string[]> {
    const ids = [...this.roles].filter(([, m]) => m.has(profileId)).map(([tripId]) => tripId);
    return Promise.resolve(ids);
  }

  activeMemberProfileIds(tripId: string): Promise<string[]> {
    return Promise.resolve([...(this.roles.get(tripId)?.keys() ?? [])]);
  }

  ensureOrganizer(tripId: string, profileId: string): Promise<void> {
    if ((this.roles.get(tripId)?.size ?? 0) === 0) this.set(tripId, profileId, "organizer");
    return Promise.resolve();
  }
}
