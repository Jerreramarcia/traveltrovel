import type { TripMembers, TripPlan, TripRole } from "../application/trip-members.js";

type Member = { name: string; role: TripRole; active: boolean };

/** Solo para los tests de `medios`, que no pueden usar `grupo` ni `viajes`: todo en memoria. */
export class FakeTripMembers implements TripMembers {
  private readonly trips = new Map<string, Map<string, Member>>();
  private readonly plans = new Map<string, TripPlan>();
  private counter = 0;

  /** Añade una persona con cuenta y devuelve su `profileId`. */
  add(tripId: string, name: string, role: TripRole): string {
    this.counter += 1;
    const profileId = `10000000-0000-4000-8000-${String(this.counter).padStart(12, "0")}`;
    const trip = this.trips.get(tripId) ?? new Map<string, Member>();
    trip.set(profileId, { name, role, active: true });
    this.trips.set(tripId, trip);
    return profileId;
  }

  setPlan(tripId: string, plan: TripPlan): void {
    this.plans.set(tripId, plan);
  }

  setRole(tripId: string, profileId: string, role: TripRole): void {
    const m = this.trips.get(tripId)?.get(profileId);
    if (m) m.role = role;
  }

  leave(tripId: string, profileId: string): void {
    const m = this.trips.get(tripId)?.get(profileId);
    if (m) m.active = false;
  }

  roleOf(tripId: string, profileId: string): Promise<TripRole | null> {
    const m = this.trips.get(tripId)?.get(profileId);
    return Promise.resolve(m?.active ? m.role : null);
  }

  namesOf(tripId: string): Promise<Map<string, string>> {
    const trip = this.trips.get(tripId) ?? new Map<string, Member>();
    return Promise.resolve(new Map([...trip].map(([id, m]) => [id, m.name])));
  }

  planOf(tripId: string): Promise<TripPlan | null> {
    const plan = this.plans.get(tripId);
    return Promise.resolve(plan ? { ...plan, stopIds: [...plan.stopIds] } : null);
  }
}
