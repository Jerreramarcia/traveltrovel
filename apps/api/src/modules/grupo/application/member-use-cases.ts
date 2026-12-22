import { DomainError } from "@app/shared";
import type { EventBus } from "../../../platform/events.js";
import {
  loadTrip,
  type TripAction,
  type TripMembership,
  type TripRepository,
} from "../../viajes/index.js";
import type { MemberLeft, OrganizerChanged, RoleChanged } from "../domain/events.js";
import type { Invitation } from "../domain/invitation.js";
import type { Participant, ParticipantRole } from "../domain/participant.js";
import type { GroupRepository } from "./group-repository.js";

export type MemberDeps = {
  repo: GroupRepository;
  /** Para el nombre del viaje y el acceso (con `membership`). */
  trips: TripRepository;
  membership: TripMembership;
  events: EventBus;
  newId(): string;
  now(): Date;
};

/** Un viajero tal como lo ve quien pide la lista. */
export type TravelerView = {
  participantId: string;
  name: string;
  role: ParticipantRole;
  isMe: boolean;
  /** Solo lo ve el organizador; para los demás es `null`. */
  contact: string | null;
};

export type PendingInvitationView = {
  invitationId: string;
  inviteeName: string | null;
  role: Invitation["role"];
  expiresAt: Date;
};

/** Roles que el organizador puede dar a un miembro con cuenta. */
export type AssignableRole = "traveler" | "viewer";

/** Acceso al viaje según el rol (404 si no es miembro activo, 403 si no basta). */
const access = (deps: MemberDeps, profileId: string, tripId: string, action: TripAction) =>
  loadTrip({ repo: deps.trips, membership: deps.membership }, profileId, tripId, action);

const notFound = () => new DomainError("NOT_FOUND", "No encontrado", 404);
const forbidden = () => new DomainError("FORBIDDEN", "Sin permiso", 403);

function travelerOf(p: Participant, profileId: string, seesContact: boolean): TravelerView {
  return {
    participantId: p.id,
    name: p.displayName,
    role: p.role,
    isMe: p.profileId === profileId,
    contact: seesContact ? p.contact : null,
  };
}

/** Un miembro activo con cuenta que puede ser organizador: nunca una persona sin cuenta. */
const isAccountMember = (p: Participant) =>
  p.leftAt === null && p.profileId !== null && p.role !== "guest";

/**
 * Pasa el cargo de `leaving` a `next` y deja fuera a `leaving` con `left`. Va dentro de una
 * transacción y en este orden: primero el viejo deja de ser organizador activo y después se nombra
 * al nuevo, así el índice de «un organizador activo por viaje» nunca ve dos.
 */
export async function handOverAndLeave(
  repo: GroupRepository,
  leaving: Participant,
  next: Participant,
  left: Pick<Participant, "leftAt"> & Partial<Pick<Participant, "displayName" | "contact">>,
): Promise<void> {
  await repo.updateParticipant({ ...leaving, ...left });
  await repo.updateParticipant({ ...next, role: "organizer" });
}

/** Miembros activos (con y sin cuenta) e invitaciones personales pendientes. Lo ve todo miembro. */
export async function listTravelers(
  deps: MemberDeps,
  profileId: string,
  tripId: string,
): Promise<{ members: TravelerView[]; pending: PendingInvitationView[] }> {
  const { role } = await access(deps, profileId, tripId, "read");
  const seesContact = role === "organizer";
  const members = await deps.repo.listActiveParticipants(tripId);
  const pending = await deps.repo.listPendingPersonal(tripId, deps.now());
  return {
    members: members.map((p) => travelerOf(p, profileId, seesContact)),
    pending: pending.map((i) => ({
      invitationId: i.id,
      inviteeName: i.inviteeName,
      role: i.role,
      expiresAt: i.expiresAt,
    })),
  };
}

/** Añade a una persona sin cuenta. El contacto es opcional y solo se guarda. Solo el organizador. */
export async function addGuest(
  deps: MemberDeps,
  profileId: string,
  tripId: string,
  input: { name: string; contact?: string | undefined },
): Promise<TravelerView> {
  await access(deps, profileId, tripId, "manage");
  const guest: Participant = {
    id: deps.newId(),
    tripId,
    profileId: null,
    displayName: input.name,
    contact: input.contact ? input.contact : null,
    role: "guest",
    joinedAt: deps.now(),
    leftAt: null,
  };
  await deps.repo.insertParticipant(guest);
  return travelerOf(guest, profileId, true);
}

/** Un participante activo de este viaje; si no, 404. */
async function activeParticipantOf(
  repo: GroupRepository,
  tripId: string,
  participantId: string,
): Promise<Participant> {
  const p = await repo.findParticipant(participantId);
  if (!p || p.tripId !== tripId || p.leftAt !== null) throw notFound();
  return p;
}

/**
 * Quita a una persona sin cuenta: conserva su fila con `leftAt` (sus gastos de la fase 4 siguen
 * contando). A un miembro con cuenta no se le puede expulsar: 403. Solo el organizador.
 */
export async function removeGuest(
  deps: MemberDeps,
  profileId: string,
  tripId: string,
  participantId: string,
): Promise<void> {
  await access(deps, profileId, tripId, "manage");
  const p = await deps.repo.findParticipant(participantId);
  if (!p || p.tripId !== tripId) throw notFound();
  if (p.role !== "guest") throw forbidden();
  if (p.leftAt !== null) return;
  await deps.repo.updateParticipant({ ...p, leftAt: deps.now() });
}

/** Cambia el rol de un miembro con cuenta entre `traveler` y `viewer`. Solo el organizador. */
export async function changeRole(
  deps: MemberDeps,
  profileId: string,
  tripId: string,
  participantId: string,
  role: AssignableRole,
): Promise<TravelerView> {
  const { trip } = await access(deps, profileId, tripId, "manage");
  const p = await activeParticipantOf(deps.repo, tripId, participantId);
  // El cargo de organizador solo se pasa al salir; a una persona sin cuenta no se le da rol.
  if (p.role === "organizer" || p.role === "guest" || p.profileId === null) throw forbidden();
  if (p.role === role) return travelerOf(p, profileId, true);
  const changed = { ...p, role };
  await deps.repo.updateParticipant(changed);
  const event: RoleChanged = {
    type: "grupo.RoleChanged",
    occurredAt: deps.now(),
    tripId,
    tripName: trip.name,
    actorProfileId: profileId,
    targetProfileId: p.profileId,
    role,
  };
  await deps.events.publish(event);
  return travelerOf(changed, profileId, true);
}

/**
 * Sale del viaje: la fila queda con `leftAt`. El organizador antes pasa el cargo a otro miembro
 * activo con cuenta (`newOrganizerParticipantId`); si no lo hay, no puede salir (las personas sin
 * cuenta no pueden organizar) y se le ofrece eliminar el viaje.
 */
export async function leaveTrip(
  deps: MemberDeps,
  profileId: string,
  tripId: string,
  newOrganizerParticipantId?: string,
): Promise<void> {
  const { trip, role } = await access(deps, profileId, tripId, "read");
  const now = deps.now();
  const base = { occurredAt: now, tripId, tripName: trip.name, actorProfileId: profileId };

  if (role !== "organizer") {
    const me = await deps.repo.findParticipantByProfile(tripId, profileId);
    if (!me || me.leftAt !== null) throw notFound();
    await deps.repo.updateParticipant({ ...me, leftAt: now });
    const left: MemberLeft = { type: "grupo.MemberLeft", ...base };
    await deps.events.publish(left);
    return;
  }

  const newOrganizerProfileId = await deps.repo.withTransaction(async (repo) => {
    // Se relee todo dentro: lo que se decide es lo que se escribe.
    const me = await repo.findParticipantByProfile(tripId, profileId);
    if (!me || me.leftAt !== null || me.role !== "organizer") throw notFound();
    const others = (await repo.listActiveParticipants(tripId)).filter(
      (p) => p.id !== me.id && isAccountMember(p),
    );
    if (others.length === 0) {
      throw new DomainError(
        "LAST_ACCOUNT_MEMBER",
        "Eres el único miembro con cuenta: elimina el viaje en lugar de salir",
        409,
      );
    }
    if (newOrganizerParticipantId === undefined) {
      throw new DomainError(
        "ORGANIZER_MUST_TRANSFER",
        "Antes de salir, elige a quién pasas el cargo de organizador",
        409,
      );
    }
    const next = await repo.findParticipant(newOrganizerParticipantId);
    if (!next || next.tripId !== tripId) throw notFound();
    if (next.id === me.id || !isAccountMember(next) || next.profileId === null) throw forbidden();
    await handOverAndLeave(repo, me, next, { leftAt: now });
    return next.profileId;
  });

  const changed: OrganizerChanged = {
    type: "grupo.OrganizerChanged",
    ...base,
    newOrganizerProfileId,
  };
  await deps.events.publish(changed);
  const left: MemberLeft = { type: "grupo.MemberLeft", ...base };
  await deps.events.publish(left);
}
