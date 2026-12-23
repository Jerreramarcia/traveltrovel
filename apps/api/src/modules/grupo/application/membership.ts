import type { TripMembership, TripRole } from "../../viajes/index.js";
import type { Participant } from "../domain/participant.js";
import type { GroupRepository } from "./group-repository.js";

export type TripMembershipDeps = {
  repo: GroupRepository;
  /** El nombre con que entra el organizador (sale de `perfil`). */
  profileName(profileId: string): Promise<string>;
  newId(): string;
  now(): Date;
};

/** Rol de viajes de un participante activo con cuenta; `null` para quien salió o no tiene cuenta. */
function tripRoleOf(p: Participant | null): TripRole | null {
  if (!p || p.leftAt !== null || p.profileId === null || p.role === "guest") return null;
  return p.role;
}

/** Implementa el puerto `TripMembership` de `viajes` sobre los participantes de `grupo`. */
export function createTripMembership(deps: TripMembershipDeps): TripMembership {
  return {
    async roleOf(tripId, profileId) {
      return tripRoleOf(await deps.repo.findParticipantByProfile(tripId, profileId));
    },

    async rolesOf(profileId) {
      const roles = new Map<string, TripRole>();
      for (const p of await deps.repo.listActiveParticipationsOf(profileId)) {
        const role = tripRoleOf(p);
        if (role) roles.set(p.tripId, role);
      }
      return roles;
    },

    async tripIdsOf(profileId) {
      const list = await deps.repo.listActiveParticipationsOf(profileId);
      return list.filter((p) => tripRoleOf(p) !== null).map((p) => p.tripId);
    },

    async activeMemberProfileIds(tripId) {
      const list = await deps.repo.listActiveParticipants(tripId);
      return list.flatMap((p) => (p.profileId === null ? [] : [p.profileId]));
    },

    async ensureOrganizer(tripId, profileId) {
      // Quien ya tiene fila (aunque saliera) o un viaje con miembros: no se toca nada.
      if (await deps.repo.findParticipantByProfile(tripId, profileId)) return;
      if ((await deps.repo.listActiveParticipants(tripId)).length > 0) return;
      const organizer: Participant = {
        id: deps.newId(),
        tripId,
        profileId,
        displayName: await deps.profileName(profileId),
        contact: null,
        role: "organizer",
        joinedAt: deps.now(),
        leftAt: null,
      };
      try {
        await deps.repo.insertParticipant(organizer);
      } catch (error) {
        // Dos llamadas a la vez: los índices únicos dejan entrar a una; la otra ya está hecha.
        if (await deps.repo.findParticipantByProfile(tripId, profileId)) return;
        throw error;
      }
    },
  };
}
