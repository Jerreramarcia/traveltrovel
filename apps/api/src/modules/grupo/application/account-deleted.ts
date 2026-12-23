import type { EventBus } from "../../../platform/events.js";
import type { TripRepository } from "../../viajes/index.js";
import type { OrganizerChanged } from "../domain/events.js";
import type { Participant } from "../domain/participant.js";
import type { GroupRepository } from "./group-repository.js";
import { handOver } from "./member-use-cases.js";

/** El nombre con que queda en los viajes de otros quien borró su cuenta. */
export const ANONYMOUS_MEMBER_NAME = "Antiguo miembro";

export type AccountDeletedDeps = {
  repo: GroupRepository;
  /** Para el nombre del viaje en el aviso de «te nombraron organizador». */
  trips: Pick<TripRepository, "findById">;
  events: EventBus;
  /** Borra el viaje y sus paradas (en `app.ts`, `TripRepository.delete`). */
  deleteTrip(tripId: string): Promise<void>;
  /** Los viajes que creó la persona (en `app.ts`, `TripRepository.listIdsByOwner`). */
  ownedTripIds(profileId: string): Promise<string[]>;
  now(): Date;
};

/**
 * Lo que falló al borrar una cuenta: solo el nombre de cada error, uno por viaje, sin ningún
 * dato de la persona. Lo registra el suscriptor.
 */
export class AccountDeletionFailed extends Error {
  constructor(readonly failures: string[]) {
    super(`account deletion: ${String(failures.length)} trips failed`);
    this.name = "AccountDeletionFailed";
  }
}

/** El sucesor elegido salió entretanto: se repite la transacción con lo que haya entonces. */
class SuccessorGone extends Error {}

const MAX_ATTEMPTS = 3;
const errorName = (error: unknown) => (error instanceof Error ? error.name : typeof error);

/**
 * Al borrar una cuenta (spec §6.2):
 * - en cada viaje que organizaba, el cargo pasa al miembro activo con cuenta que entró antes
 *   (nunca a quien salió ni a una persona sin cuenta); si no queda ninguno, el viaje se elimina
 *   con sus datos de grupo;
 * - todas sus participaciones quedan fuera y anonimizadas;
 * - sus invitaciones abiertas se revocan;
 * - los viajes que creó y que no tienen ninguna fila de grupo (un `ensureOrganizer` que falló) se
 *   eliminan también.
 * Cada viaje va por su cuenta: si uno falla se sigue con los demás y al final se lanza
 * `AccountDeletionFailed`.
 */
export async function handleAccountDeleted(
  deps: AccountDeletedDeps,
  profileId: string,
): Promise<void> {
  const now = deps.now();
  const failures: string[] = [];
  const attempt = async (work: () => Promise<void>) => {
    try {
      await work();
    } catch (error) {
      failures.push(errorName(error));
    }
  };

  // Antes de tocar nada: después, los viajes que se borren aquí ya no tendrán filas de grupo.
  const orphans: string[] = [];
  for (const tripId of await deps.ownedTripIds(profileId)) {
    if (!(await deps.repo.hasParticipants(tripId))) orphans.push(tripId);
  }

  for (const participation of await deps.repo.listParticipationsOf(profileId)) {
    await attempt(() => leaveForGood(deps, participation, now));
  }
  for (const tripId of orphans) await attempt(() => deps.deleteTrip(tripId));
  await deps.repo.revokeInvitationsCreatedBy(profileId, now);
  if (failures.length > 0) throw new AccountDeletionFailed(failures);
}

type Outcome =
  { kind: "done" } | { kind: "orphan" } | { kind: "handedOver"; newOrganizerProfileId: string };

async function leaveForGood(
  deps: AccountDeletedDeps,
  participation: Participant,
  now: Date,
): Promise<void> {
  const { tripId } = participation;
  let outcome: Outcome | undefined;
  for (let n = 1; outcome === undefined; n++) {
    try {
      outcome = await deps.repo.withTransaction((repo) => decide(repo, participation.id, now));
    } catch (error) {
      if (!(error instanceof SuccessorGone) || n >= MAX_ATTEMPTS) throw error;
    }
  }

  if (outcome.kind === "orphan") {
    // Solo, o solo con personas sin cuenta: el viaje se elimina, como antes de los grupos. Su fila
    // ya está anonimizada, así que si esto falla no queda ningún dato personal.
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

/**
 * Dentro de una transacción. Lo primero es anonimizar, pase lo que pase después. Las salidas y el
 * nombramiento son actualizaciones condicionales: si algo cambió entretanto, se lanza y se repite.
 */
async function decide(repo: GroupRepository, participantId: string, now: Date): Promise<Outcome> {
  const me = await repo.findParticipant(participantId);
  if (!me) return { kind: "done" };
  await repo.anonymizeParticipant(me.id, ANONYMOUS_MEMBER_NAME);
  if (me.leftAt !== null) return { kind: "done" };

  if (me.role !== "organizer") {
    if (await repo.markParticipantLeft(me.id, now, ["traveler", "spender", "viewer"])) {
      return { kind: "done" };
    }
    // Le acaban de nombrar organizador: se repite por la rama del organizador.
    throw new SuccessorGone();
  }

  // Ya vienen por `joinedAt` ascendente.
  const next = (await repo.listActiveParticipants(me.tripId)).find(
    (p) => p.id !== me.id && p.profileId !== null && p.role !== "guest",
  );
  if (!next?.profileId) return { kind: "orphan" };
  const result = await handOver(repo, me.id, next.id, now);
  if (result === "alreadyLeft") return { kind: "done" };
  if (result === "successorGone") throw new SuccessorGone();
  return { kind: "handedOver", newOrganizerProfileId: next.profileId };
}
