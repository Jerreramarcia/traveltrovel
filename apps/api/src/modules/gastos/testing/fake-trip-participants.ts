import type { Currency } from "@app/shared";
import type {
  ParticipantInfo,
  TripParticipants,
  TripRole,
} from "../application/trip-participants.js";

/** Solo para los tests de `gastos`, que no pueden usar `grupo` ni `viajes`: personas en memoria. */
export class FakeTripParticipants implements TripParticipants {
  private readonly trips = new Map<
    string,
    { name: string; currency: Currency; timeZone: string }
  >();
  private readonly people = new Map<string, ParticipantInfo[]>();
  private counter = 0;

  addTrip(
    tripId: string,
    name = "Kioto",
    currency: Currency = "EUR",
    timeZone = "Asia/Tokyo",
  ): void {
    this.trips.set(tripId, { name, currency, timeZone });
    this.people.set(tripId, []);
  }

  /** Añade una persona; `joinedAt` crece con cada una para que el orden sea el de las altas. */
  add(
    tripId: string,
    name: string,
    role: ParticipantInfo["role"],
    options: { profileId?: string | null; left?: boolean } = {},
  ): ParticipantInfo {
    this.counter += 1;
    const profileId =
      options.profileId === undefined
        ? role === "guest"
          ? null
          : `10000000-0000-4000-8000-${String(this.counter).padStart(12, "0")}`
        : options.profileId;
    const joinedAt = new Date(Date.UTC(2026, 0, 1, 0, this.counter));
    const person: ParticipantInfo = {
      id: `20000000-0000-4000-8000-${String(this.counter).padStart(12, "0")}`,
      profileId,
      name,
      role,
      joinedAt,
      leftAt: options.left ? new Date(Date.UTC(2026, 6, 1)) : null,
    };
    this.people.set(tripId, [...(this.people.get(tripId) ?? []), person]);
    return person;
  }

  /** La persona sale del viaje. */
  leave(tripId: string, participantId: string): void {
    this.people.set(
      tripId,
      (this.people.get(tripId) ?? []).map((p) =>
        p.id === participantId ? { ...p, leftAt: new Date(Date.UTC(2026, 6, 1)) } : p,
      ),
    );
  }

  /** Borra su cuenta: sale del viaje y queda como «Antiguo miembro», sin cuenta. */
  anonymize(tripId: string, participantId: string): void {
    this.people.set(
      tripId,
      (this.people.get(tripId) ?? []).map((p) =>
        p.id === participantId
          ? {
              ...p,
              name: "Antiguo miembro",
              profileId: null,
              leftAt: new Date(Date.UTC(2026, 6, 1)),
            }
          : p,
      ),
    );
  }

  roleOf(tripId: string, profileId: string): Promise<TripRole | null> {
    const found = (this.people.get(tripId) ?? []).find(
      (p) => p.profileId === profileId && p.leftAt === null,
    );
    return Promise.resolve(found && found.role !== "guest" ? found.role : null);
  }

  list(tripId: string): Promise<ParticipantInfo[]> {
    return Promise.resolve([...(this.people.get(tripId) ?? [])]);
  }

  tripInfo(tripId: string): Promise<{ name: string; currency: Currency; timeZone: string } | null> {
    return Promise.resolve(this.trips.get(tripId) ?? null);
  }

  participantIdsOf(profileId: string): Promise<string[]> {
    return Promise.resolve(
      [...this.people.values()]
        .flat()
        .filter((p) => p.profileId === profileId)
        .map((p) => p.id),
    );
  }
}
