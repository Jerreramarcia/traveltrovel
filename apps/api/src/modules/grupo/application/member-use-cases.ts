import { DomainError } from "@app/shared";
import type { EventBus } from "../../../platform/events.js";
import {
  loadTrip,
  type TripAction,
  type TripMembership,
  type TripRepository,
} from "../../viajes/index.js";
import type {
  GuestClaimUndone,
  MemberLeft,
  OrganizerChanged,
  RoleChanged,
} from "../domain/events.js";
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
  /** El nombre de la ficha sin cuenta que ocupó esta cuenta; `null` si no ocupó ninguna. */
  claimedFromName: string | null;
};

export type PendingInvitationView = {
  invitationId: string;
  inviteeName: string | null;
  role: Invitation["role"];
  expiresAt: Date;
};

/** Roles que el organizador puede dar a un miembro con cuenta. */
export type AssignableRole = "traveler" | "spender" | "viewer";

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
    // Como el contacto, solo lo ve el organizador.
    claimedFromName: seesContact ? p.claimedFromName : null,
  };
}

/** Un miembro activo con cuenta que puede ser organizador: nunca una persona sin cuenta. */
const isAccountMember = (p: Participant) =>
  p.leftAt === null && p.profileId !== null && p.role !== "guest";

export type HandOverResult = "done" | "alreadyLeft" | "successorGone";

/**
 * Pasa el cargo de `leavingId` a `nextId` dentro de una transacción. Lo leído antes no está
 * bloqueado, así que las dos escrituras son condicionales y se comprueban, en este orden:
 * 1. el viejo sale solo si sigue siendo el organizador activo (`alreadyLeft` si otra petición ya
 *    lo hizo: no hay nada más que hacer ni que avisar);
 * 2. el nuevo pasa a organizador solo si sigue activo y con cuenta (`successorGone` si salió
 *    entretanto o si el índice de «un organizador activo» lo impide).
 * Así el índice nunca ve dos organizadores y nadie que salió vuelve como organizador. Con
 * `successorGone` quien llama tiene que lanzar para deshacer la salida del viejo.
 */
export async function handOver(
  repo: GroupRepository,
  leavingId: string,
  nextId: string,
  now: Date,
): Promise<HandOverResult> {
  if (!(await repo.markParticipantLeft(leavingId, now, ["organizer"]))) return "alreadyLeft";
  try {
    const promoted = await repo.updateParticipantRole(nextId, "organizer", [
      "traveler",
      "spender",
      "viewer",
    ]);
    return promoted ? "done" : "successorGone";
  } catch {
    // Otro organizador activo a la vez (índice único): se trata como un sucesor que ya no vale.
    return "successorGone";
  }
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
    claimedFromName: null,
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
  // Condicional: quitarla dos veces a la vez no cambia la fecha de la primera.
  await deps.repo.markParticipantLeft(p.id, deps.now(), ["guest"]);
}

/**
 * Deshace la unión de una cuenta con una ficha sin cuenta: la ficha vuelve a ser una persona sin
 * cuenta con su nombre de antes (conserva su id y sus gastos) y la cuenta recibe una fila nueva con
 * el rol que tenía, desde ahora. Solo el organizador. 404 si la ficha no se ocupó. Se autoriza
 * antes de abrir la transacción; dentro, la liberación es condicional: dos deshacer a la vez
 * dejan una sola fila nueva.
 */
export async function undoGuestClaim(
  deps: MemberDeps,
  profileId: string,
  tripId: string,
  participantId: string,
): Promise<TravelerView> {
  const { trip } = await access(deps, profileId, tripId, "manage");
  const now = deps.now();
  const id = deps.newId();
  const { view, memberProfileId } = await deps.repo.withTransaction(async (repo) => {
    const claimed = await repo.findParticipant(participantId);
    if (!claimed || claimed.tripId !== tripId || claimed.claimedFromName === null) {
      throw notFound();
    }
    if (claimed.profileId === null) throw notFound();
    if (!(await repo.releaseClaim(claimed.id))) throw notFound();
    await repo.insertParticipant({
      id,
      tripId,
      profileId: claimed.profileId,
      displayName: claimed.displayName,
      contact: null,
      role: claimed.role,
      claimedFromName: null,
      joinedAt: now,
      leftAt: claimed.leftAt,
    });
    const restored = await repo.findParticipant(claimed.id);
    if (!restored) throw notFound();
    return { view: travelerOf(restored, profileId, true), memberProfileId: claimed.profileId };
  });
  // Tras confirmar: `cartera` borra las reservas privadas de la cuenta en este viaje.
  const undone: GuestClaimUndone = {
    type: "grupo.GuestClaimUndone",
    occurredAt: now,
    tripId,
    tripName: trip.name,
    actorProfileId: profileId,
    memberProfileId,
  };
  await deps.events.publish(undone);
  return view;
}

/** Cambia el rol de un miembro con cuenta entre `traveler`, `spender` y `viewer`. Solo el organizador. */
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
  // Condicional: si salió entretanto no vuelve, y a quien acaban de nombrar organizador no se le baja.
  if (!(await deps.repo.updateParticipantRole(p.id, role, ["traveler", "spender", "viewer"]))) {
    const fresh = await deps.repo.findParticipant(p.id);
    if (!fresh || fresh.leftAt !== null) throw notFound();
    throw forbidden();
  }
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
  return travelerOf({ ...p, role }, profileId, true);
}

type LeaveOutcome =
  { kind: "none" } | { kind: "left" } | { kind: "handedOver"; newOrganizerProfileId: string };

const mustTransfer = (message: string) => new DomainError("ORGANIZER_MUST_TRANSFER", message, 409);

/**
 * Sale del viaje: la fila queda con `leftAt`. El organizador antes pasa el cargo a otro miembro
 * activo con cuenta (`newOrganizerParticipantId`); si no lo hay, no puede salir (las personas sin
 * cuenta no pueden organizar) y se le ofrece eliminar el viaje. Salir dos veces a la vez (doble
 * toque) sale una vez y avisa una vez.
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
  const leaving = { deps, profileId, tripId, now, newOrganizerParticipantId };
  const outcome =
    role === "organizer" ? await leaveAsOrganizer(leaving) : await leaveAsMember(leaving);

  if (outcome.kind === "none") return;
  if (outcome.kind === "handedOver") {
    const changed: OrganizerChanged = {
      type: "grupo.OrganizerChanged",
      ...base,
      newOrganizerProfileId: outcome.newOrganizerProfileId,
    };
    await deps.events.publish(changed);
  }
  const left: MemberLeft = { type: "grupo.MemberLeft", ...base };
  await deps.events.publish(left);
}

type Leaving = {
  deps: MemberDeps;
  profileId: string;
  tripId: string;
  now: Date;
  newOrganizerParticipantId: string | undefined;
};

async function leaveAsMember(leaving: Leaving): Promise<LeaveOutcome> {
  const { deps, profileId, tripId, now } = leaving;
  const me = await deps.repo.findParticipantByProfile(tripId, profileId);
  // Otra petición ya le sacó (doble toque): nada que hacer ni que avisar.
  if (!me || me.leftAt !== null) return { kind: "none" };
  if (await deps.repo.markParticipantLeft(me.id, now, ["traveler", "spender", "viewer"])) {
    return { kind: "left" };
  }
  // No salió: o ya había salido, o le acaban de nombrar organizador y tiene que pasar el cargo.
  const fresh = await deps.repo.findParticipant(me.id);
  if (fresh?.leftAt === null && fresh.role === "organizer") return await leaveAsOrganizer(leaving);
  return { kind: "none" };
}

async function leaveAsOrganizer(leaving: Leaving): Promise<LeaveOutcome> {
  const { deps, profileId, tripId, now, newOrganizerParticipantId } = leaving;
  return await deps.repo.withTransaction(async (repo): Promise<LeaveOutcome> => {
    // Estas lecturas no bloquean nada: deciden los errores, pero lo que se escribe lo protegen las
    // actualizaciones condicionales de `handOver`.
    const me = await repo.findParticipantByProfile(tripId, profileId);
    if (!me || me.leftAt !== null) return { kind: "none" };
    if (me.role !== "organizer") throw notFound();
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
      throw mustTransfer("Antes de salir, elige a quién pasas el cargo de organizador");
    }
    const next = await repo.findParticipant(newOrganizerParticipantId);
    if (!next || next.tripId !== tripId) throw notFound();
    if (next.id === me.id || !isAccountMember(next) || next.profileId === null) throw forbidden();
    const result = await handOver(repo, me.id, next.id, now);
    if (result === "alreadyLeft") return { kind: "none" };
    // Lanzar deshace la salida: el organizador sigue siéndolo.
    if (result === "successorGone") {
      throw mustTransfer("La persona elegida ya no puede organizar el viaje: elige a otra");
    }
    return { kind: "handedOver", newOrganizerProfileId: next.profileId };
  });
}
