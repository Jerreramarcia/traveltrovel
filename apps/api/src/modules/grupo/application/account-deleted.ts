import type { EventBus } from "../../../platform/events.js";
import type { TripRepository } from "../../viajes/index.js";
import type { OrganizerChanged } from "../domain/events.js";
import type { Participant } from "../domain/participant.js";
import type { GroupRepository } from "./group-repository.js";
import { handOverAndLeave } from "./member-use-cases.js";

/** El nombre con que queda en los viajes de otros quien borró su cuenta. */
export const ANONYMOUS_MEMBER_NAME = "Antiguo miembro";

export type AccountDeletedDeps = {
  repo: GroupRepository;
  /** Para el nombre del viaje en el aviso de «te nombraron organizador». */
  trips: Pick<TripRepository, "findById">;
  events: EventBus;
  /** Borra el viaje y sus paradas (en `app.ts`, `TripRepository.delete`). */
  deleteTrip(tripId: string): Promise<void>;
  now(): Date;
};

/** Sin nombre ni contacto, y fuera del viaje (quien ya había salido conserva su fecha). */
const anonymized = (p: Participant, now: Date) => ({
  leftAt: p.leftAt ?? now,
  displayName: ANONYMOUS_MEMBER_NAME,
  contact: null,
});

/**
 * Al borrar una cuenta (spec §6.2):
 * - en cada viaje que organizaba, el cargo pasa al miembro activo con cuenta que entró antes
 *   (nunca a quien salió ni a una persona sin cuenta); si no queda ninguno, el viaje se elimina
 *   con sus datos de grupo;
 * - todas sus participaciones quedan fuera y anonimizadas;
 * - sus invitaciones abiertas se revocan.
 * Cada viaje va por su cuenta: si uno falla se sigue con los demás y al final se lanza.
 */
export async function handleAccountDeleted(
  deps: AccountDeletedDeps,
  profileId: string,
): Promise<void> {
  const now = deps.now();
  let failures = 0;
  for (const participation of await deps.repo.listParticipationsOf(profileId)) {
    try {
      await leaveForGood(deps, participation, now);
    } catch {
      failures += 1;
    }
  }
  await deps.repo.revokeInvitationsCreatedBy(profileId, now);
  if (failures > 0) {
    throw new Error(`account deletion: ${String(failures)} participations failed`);
  }
}

async function leaveForGood(
  deps: AccountDeletedDeps,
  participation: Participant,
  now: Date,
): Promise<void> {
  const { tripId } = participation;
  const outcome = await deps.repo.withTransaction(async (repo) => {
    // Se relee dentro: el sucesor se elige con lo que hay al escribir.
    const me = await repo.findParticipant(participation.id);
    if (!me) return { kind: "gone" } as const;
    if (me.role !== "organizer" || me.leftAt !== null) {
      await repo.updateParticipant({ ...me, ...anonymized(me, now) });
      return { kind: "left" } as const;
    }
    // Ya vienen por `joinedAt` ascendente.
    const next = (await repo.listActiveParticipants(tripId)).find(
      (p) => p.id !== me.id && p.profileId !== null && p.role !== "guest",
    );
    if (!next?.profileId) return { kind: "orphan" } as const;
    await handOverAndLeave(repo, me, next, anonymized(me, now));
    return { kind: "handedOver", newOrganizerProfileId: next.profileId } as const;
  });

  if (outcome.kind === "orphan") {
    // Solo, o solo con personas sin cuenta: el viaje se elimina, como antes de los grupos.
    await deps.deleteTrip(tripId);
    await deps.repo.deleteTripData(tripId);
    return;
  }
  if (outcome.kind !== "handedOver") return;
  const trip = await deps.trips.findById(tripId);
  const event: OrganizerChanged = {
    type: "grupo.OrganizerChanged",
    occurredAt: now,
    tripId,
    tripName: trip?.name ?? "",
    actorProfileId: null,
    newOrganizerProfileId: outcome.newOrganizerProfileId,
  };
  await deps.events.publish(event);
}
