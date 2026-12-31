import type { TripRepository } from "../application/trip-repository.js";
import type { Stop, Trip } from "../domain/trip.js";

type State = { trips: Map<string, Trip>; stops: Map<string, Stop> };

export class InMemoryTripRepository implements TripRepository {
  private state: State = { trips: new Map(), stops: new Map() };

  findById(id: string): Promise<Trip | null> {
    return Promise.resolve(this.state.trips.get(id) ?? null);
  }

  /** Un solo proceso y operaciones sin esperas intermedias de otro: nada que bloquear. */
  findByIdForUpdate(id: string): Promise<Trip | null> {
    return this.findById(id);
  }

  listByIds(ids: string[]): Promise<Trip[]> {
    const wanted = new Set(ids);
    const trips = [...this.state.trips.values()]
      .filter((t) => wanted.has(t.id))
      .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.id.localeCompare(b.id));
    return Promise.resolve(trips);
  }

  listEndingBetween(from: string, to: string): Promise<Trip[]> {
    const trips = [...this.state.trips.values()]
      .filter((t) => t.endDate >= from && t.endDate <= to)
      .sort((a, b) => a.endDate.localeCompare(b.endDate) || a.id.localeCompare(b.id));
    return Promise.resolve(trips);
  }

  insert(trip: Trip): Promise<void> {
    if (this.state.trips.has(trip.id)) return Promise.reject(new Error("Trip id already exists"));
    this.state.trips.set(trip.id, trip);
    return Promise.resolve();
  }

  update(trip: Trip): Promise<boolean> {
    if (!this.state.trips.has(trip.id)) return Promise.resolve(false);
    this.state.trips.set(trip.id, trip);
    return Promise.resolve(true);
  }

  anonymizeSourcePlanAuthor(planIds: string[], authorName: string): Promise<void> {
    for (const [id, trip] of this.state.trips) {
      if (trip.sourcePlan && planIds.includes(trip.sourcePlan.planId)) {
        this.state.trips.set(id, { ...trip, sourcePlan: { ...trip.sourcePlan, authorName } });
      }
    }
    return Promise.resolve();
  }

  delete(id: string): Promise<boolean> {
    const existed = this.state.trips.delete(id);
    this.dropStopsOf([id]);
    return Promise.resolve(existed);
  }

  listIdsByOwner(ownerProfileId: string): Promise<string[]> {
    return Promise.resolve(
      [...this.state.trips.values()]
        .filter((t) => t.ownerProfileId === ownerProfileId)
        .map((t) => t.id),
    );
  }

  getStops(tripId: string): Promise<Stop[]> {
    return Promise.resolve(this.stopsOf(tripId));
  }

  stopExists(stopId: string): Promise<boolean> {
    return Promise.resolve(this.state.stops.has(stopId));
  }

  replaceDayStops(tripId: string, dayNumbers: number[], stops: Stop[]): Promise<void> {
    for (const stop of stops) {
      if (stop.tripId !== tripId || !dayNumbers.includes(stop.dayNumber)) {
        return Promise.reject(new Error("Stop outside the replaced trip or days"));
      }
    }
    const positions = new Set<string>();
    const kept = this.stopsOf(tripId).filter((s) => !dayNumbers.includes(s.dayNumber));
    for (const stop of [...kept, ...stops]) {
      const key = `${String(stop.dayNumber)}:${String(stop.position)}`;
      if (positions.has(key)) return Promise.reject(new Error("Duplicate stop position"));
      positions.add(key);
    }
    for (const stop of this.stopsOf(tripId)) {
      if (dayNumbers.includes(stop.dayNumber)) this.state.stops.delete(stop.id);
    }
    for (const stop of stops) this.state.stops.set(stop.id, stop);
    return Promise.resolve();
  }

  /** Trabaja sobre una copia del estado y la confirma solo si `fn` termina bien. */
  async withTransaction<T>(fn: (repo: TripRepository) => Promise<T>): Promise<T> {
    const snapshot: State = { trips: new Map(this.state.trips), stops: new Map(this.state.stops) };
    try {
      return await fn(this);
    } catch (error) {
      this.state = snapshot;
      throw error;
    }
  }

  private stopsOf(tripId: string): Stop[] {
    return [...this.state.stops.values()]
      .filter((s) => s.tripId === tripId)
      .sort((a, b) => a.dayNumber - b.dayNumber || a.position - b.position);
  }

  private dropStopsOf(tripIds: string[]): void {
    for (const stop of [...this.state.stops.values()]) {
      if (tripIds.includes(stop.tripId)) this.state.stops.delete(stop.id);
    }
  }
}
