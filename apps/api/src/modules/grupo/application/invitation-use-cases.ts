import { DomainError } from "@app/shared";
import type { EventBus } from "../../../platform/events.js";
import { loadTrip, type TripMembership, type TripRepository } from "../../viajes/index.js";
import type { GuestClaimed, InvitationDeclined, MemberJoined } from "../domain/events.js";
import {
  INVITATION_TTL_DAYS,
  firstName,
  invitationState,
  type Invitation,
} from "../domain/invitation.js";
import type { GroupRepository } from "./group-repository.js";

export type InvitationDeps = {
  repo: GroupRepository;
  /** Para el nombre y las fechas del viaje (y el acceso, con `membership`). */
  trips: TripRepository;
  membership: TripMembership;
  /** El nombre de una persona con cuenta (sale de `perfil`); vacío si no existe. */
  profileName(profileId: string): Promise<string>;
  events: EventBus;
  newId(): string;
  /** Token nuevo de 22 caracteres (`newInvitationToken`). */
  newToken(): string;
  now(): Date;
};

export type InvitableRole = Invitation["role"];

export type InvitationPreview = {
  kind: Invitation["kind"];
  role: InvitableRole;
  trip: { name: string; startDate: string; endDate: string };
  inviterFirstName: string;
  memberCount: number;
};

const DAY_MS = 24 * 60 * 60 * 1000;

const notFound = () => new DomainError("NOT_FOUND", "No encontrado", 404);
const guestAlreadyClaimed = () =>
  new DomainError("GUEST_ALREADY_CLAIMED", "Esa persona ya la ocupó otra cuenta", 409);
/** Caducada, cancelada, usada o rechazada: el mismo 410, sin ningún dato del viaje. */
const expired = () => new DomainError("INVITATION_EXPIRED", "Esta invitación ha caducado", 410);

/** Invitar y gestionar las invitaciones es solo del organizador (404 si no es miembro, 403 si no basta). */
async function requireOrganizer(
  deps: InvitationDeps,
  profileId: string,
  tripId: string,
): Promise<void> {
  await loadTrip({ repo: deps.trips, membership: deps.membership }, profileId, tripId, "manage");
}

function newInvitation(
  deps: InvitationDeps,
  fields: Pick<Invitation, "tripId" | "kind" | "role" | "inviteeName" | "createdBy">,
  now: Date,
): Invitation {
  return {
    id: deps.newId(),
    token: deps.newToken(),
    createdAt: now,
    expiresAt: new Date(now.getTime() + INVITATION_TTL_DAYS * DAY_MS),
    revokedAt: null,
    usedAt: null,
    declinedAt: null,
    ...fields,
  };
}

/**
 * Dos peticiones a la vez sobre el enlace general chocan en el índice de «un enlace no revocado
 * por viaje» y una falla; repetirla una vez la resuelve, porque ya ve el enlace de la otra.
 * Un `DomainError` es una respuesta, no un choque: nunca se repite.
 */
async function retryOnce<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof DomainError) throw error;
    return await work();
  }
}

/** Quien acepta ya estaba dentro (otra petición le reactivó a la vez): se deshace lo hecho. */
class AlreadyJoined extends Error {
  constructor(readonly tripId: string) {
    super("already joined");
  }
}

/** El enlace general vigente (o `null`) y las invitaciones personales pendientes. */
export async function listInvitations(
  deps: InvitationDeps,
  profileId: string,
  tripId: string,
): Promise<{ link: Invitation | null; pending: Invitation[] }> {
  await requireOrganizer(deps, profileId, tripId);
  const now = deps.now();
  const link = await deps.repo.findCurrentLink(tripId);
  return {
    link: link && invitationState(link, now) === "valid" ? link : null,
    pending: await deps.repo.listPendingPersonal(tripId, now),
  };
}

/** Crea el enlace general o, si hay uno vigente, le cambia el rol conservando el token. */
export async function upsertLinkInvitation(
  deps: InvitationDeps,
  profileId: string,
  tripId: string,
  role: InvitableRole,
): Promise<Invitation> {
  await requireOrganizer(deps, profileId, tripId);
  const now = deps.now();
  return await retryOnce(() =>
    deps.repo.withTransaction(async (repo) => {
      const current = await repo.findCurrentLink(tripId);
      if (current && invitationState(current, now) === "valid") {
        if (current.role === role) return current;
        const changed = { ...current, role };
        await repo.updateInvitation(changed);
        return changed;
      }
      // Uno caducado se retira: el nuevo lleva otro token y otros 7 días.
      if (current) await repo.updateInvitation({ ...current, revokedAt: now });
      const fresh = newInvitation(
        deps,
        { tripId, kind: "link", role, inviteeName: null, createdBy: profileId },
        now,
      );
      await repo.insertInvitation(fresh);
      return fresh;
    }),
  );
}

/** Revoca el enlace general y crea otro con el mismo rol (o `traveler` si no había). */
export async function regenerateLinkInvitation(
  deps: InvitationDeps,
  profileId: string,
  tripId: string,
): Promise<Invitation> {
  await requireOrganizer(deps, profileId, tripId);
  const now = deps.now();
  return await retryOnce(() =>
    deps.repo.withTransaction(async (repo) => {
      const current = await repo.findCurrentLink(tripId);
      if (current) await repo.updateInvitation({ ...current, revokedAt: now });
      const fresh = newInvitation(
        deps,
        {
          tripId,
          kind: "link",
          role: current?.role ?? "traveler",
          inviteeName: null,
          createdBy: profileId,
        },
        now,
      );
      await repo.insertInvitation(fresh);
      return fresh;
    }),
  );
}

/** Invitación personal de un solo uso para una persona con nombre. */
export async function createPersonalInvitation(
  deps: InvitationDeps,
  profileId: string,
  tripId: string,
  input: { inviteeName: string; role: InvitableRole },
): Promise<Invitation> {
  await requireOrganizer(deps, profileId, tripId);
  const invitation = newInvitation(
    deps,
    {
      tripId,
      kind: "personal",
      role: input.role,
      inviteeName: input.inviteeName,
      createdBy: profileId,
    },
    deps.now(),
  );
  await deps.repo.insertInvitation(invitation);
  return invitation;
}

/** Cancela una invitación del viaje; cancelar una ya cancelada no cambia nada. */
export async function cancelInvitation(
  deps: InvitationDeps,
  profileId: string,
  tripId: string,
  invitationId: string,
): Promise<void> {
  await requireOrganizer(deps, profileId, tripId);
  const invitation = await deps.repo.findInvitationById(invitationId);
  if (!invitation || invitation.tripId !== tripId) throw notFound();
  if (invitation.revokedAt !== null) return;
  await deps.repo.updateInvitation({ ...invitation, revokedAt: deps.now() });
}

/** Vista previa pública: solo lo imprescindible, y nada del viaje si la invitación ya no vale. */
export async function previewInvitation(
  deps: InvitationDeps,
  token: string,
): Promise<InvitationPreview> {
  const invitation = await deps.repo.findInvitationByToken(token);
  if (!invitation) throw notFound();
  if (invitationState(invitation, deps.now()) !== "valid") throw expired();
  const trip = await deps.trips.findById(invitation.tripId);
  if (!trip) throw notFound();
  const members = await deps.repo.listActiveParticipants(invitation.tripId);
  return {
    kind: invitation.kind,
    role: invitation.role,
    trip: { name: trip.name, startDate: trip.startDate, endDate: trip.endDate },
    inviterFirstName: firstName(await deps.profileName(invitation.createdBy)),
    // Solo cuentan los miembros activos con cuenta.
    memberCount: members.filter((p) => p.profileId !== null).length,
  };
}

/**
 * Las personas sin cuenta activas del viaje de una invitación válida que esta cuenta puede
 * ocupar. Vacía si la cuenta ya tiene fila en el viaje (también si salió): entonces aceptar
 * reactiva la suya.
 */
export async function listClaimableGuests(
  deps: InvitationDeps,
  profileId: string,
  token: string,
): Promise<{ id: string; displayName: string }[]> {
  const invitation = await deps.repo.findInvitationByToken(token);
  if (!invitation) throw notFound();
  if (invitationState(invitation, deps.now()) !== "valid") throw expired();
  if (await deps.repo.findParticipantByProfile(invitation.tripId, profileId)) return [];
  const members = await deps.repo.listActiveParticipants(invitation.tripId);
  return members
    .filter((p) => p.profileId === null && p.role === "guest")
    .map((p) => ({ id: p.id, displayName: p.displayName }));
}

/**
 * Une a la persona al viaje con el rol de la invitación. Es idempotente: un miembro activo
 * recibe el viaje sin cambios ni evento. Quien salió reactiva su misma fila. Una invitación
 * personal se marca como usada con una actualización condicional: de dos aceptaciones a la
 * vez, solo una entra y la otra recibe 410.
 *
 * Con `claimGuestId` la cuenta ocupa la ficha de una persona sin cuenta del mismo viaje (404 si
 * no lo es): la fila conserva su id, así que los gastos de esa persona pasan a la cuenta. Es una
 * actualización condicional: de dos ocupaciones a la vez, la segunda recibe 409
 * `GUEST_ALREADY_CLAIMED` y se deshace todo, también el uso de la invitación. Si la cuenta ya
 * tiene fila en el viaje, `claimGuestId` se ignora.
 */
export async function acceptInvitation(
  deps: InvitationDeps,
  profileId: string,
  token: string,
  opts: { claimGuestId?: string } = {},
): Promise<{ tripId: string }> {
  const now = deps.now();
  type Outcome =
    | { tripId: string; joined: false }
    | { tripId: string; joined: true; tripName: string }
    | { tripId: string; joined: true; claimed: GuestClaimed };
  const isActive = async (repo: GroupRepository, tripId: string) =>
    (await repo.findParticipantByProfile(tripId, profileId))?.leftAt === null;

  // El viaje y el nombre se leen antes de abrir la transacción: salen de otros módulos, que usan
  // la conexión de fuera, y en Workers la transacción ocupa la única que tiene la petición.
  // Dentro solo se usa el repositorio de la transacción (si no, se esperaría a sí misma).
  const found = await deps.repo.findInvitationByToken(token);
  if (!found) throw notFound();
  const trip = await deps.trips.findById(found.tripId);
  const displayName = await deps.profileName(profileId);

  let outcome: Outcome;
  try {
    outcome = await deps.repo.withTransaction(async (repo): Promise<Outcome> => {
      const invitation = await repo.findInvitationByToken(token);
      if (!invitation) throw notFound();
      const { tripId } = invitation;
      const existing = await repo.findParticipantByProfile(tripId, profileId);
      if (existing && existing.leftAt === null) return { tripId, joined: false };
      if (invitationState(invitation, now) !== "valid") throw expired();
      // El viaje de una invitación no cambia nunca: el leído fuera es el suyo. Leerlo dentro
      // tampoco lo bloqueaba, así que un borrado a la vez es la misma carrera de antes.
      if (!trip || trip.id !== tripId) throw notFound();
      if (invitation.kind === "personal" && !(await repo.markInvitationUsed(invitation.id, now))) {
        // La misma persona aceptó a la vez desde otro sitio: ya está dentro.
        if (await isActive(repo, tripId)) return { tripId, joined: false };
        throw expired();
      }
      if (existing) {
        const reactivated = await repo.reactivateParticipant(existing.id, {
          role: invitation.role,
          displayName: displayName || existing.displayName,
          now,
        });
        // Otra petición le reactivó entretanto: lanzar deshace la marca de uso de la invitación.
        if (!reactivated) throw new AlreadyJoined(tripId);
      } else if (opts.claimGuestId !== undefined) {
        const guest = await repo.findParticipant(opts.claimGuestId);
        if (!guest || guest.tripId !== tripId) throw notFound();
        // Ya ocupada por otra cuenta: lo mismo que perder la carrera de la actualización condicional.
        if (guest.claimedFromName !== null) throw guestAlreadyClaimed();
        if (guest.profileId !== null || guest.role !== "guest" || guest.leftAt !== null) {
          throw notFound();
        }
        const claimed = await repo.claimGuest(guest.id, {
          profileId,
          role: invitation.role,
          displayName: displayName || guest.displayName,
          claimedFromName: guest.displayName,
        });
        if (!claimed) throw guestAlreadyClaimed();
        const organizer = (await repo.listActiveParticipants(tripId)).find(
          (p) => p.role === "organizer",
        );
        if (organizer?.profileId) {
          return {
            tripId,
            joined: true,
            claimed: {
              type: "grupo.GuestClaimed",
              occurredAt: now,
              tripId,
              tripName: trip.name,
              actorProfileId: profileId,
              organizerProfileId: organizer.profileId,
              guestName: guest.displayName,
              memberProfileId: profileId,
            },
          };
        }
        return { tripId, joined: true, tripName: trip.name };
      } else {
        await repo.insertParticipant({
          id: deps.newId(),
          tripId,
          profileId,
          displayName,
          contact: null,
          role: invitation.role,
          claimedFromName: null,
          joinedAt: now,
          leftAt: null,
        });
      }
      return { tripId, joined: true, tripName: trip.name };
    });
  } catch (error) {
    if (error instanceof AlreadyJoined) return { tripId: error.tripId };
    if (error instanceof DomainError) throw error;
    // Dos aceptaciones a la vez de la misma persona con el enlace general: el índice único
    // deja entrar a una; la otra ya está hecha. Si la comprobación también falla, manda el
    // error original, que es el que explica lo ocurrido.
    let joinedMeanwhile: string | null = null;
    try {
      const invitation = await deps.repo.findInvitationByToken(token);
      if (invitation && (await isActive(deps.repo, invitation.tripId))) {
        joinedMeanwhile = invitation.tripId;
      }
    } catch {
      throw error;
    }
    if (joinedMeanwhile !== null) return { tripId: joinedMeanwhile };
    throw error;
  }

  // Tras confirmar la transacción.
  if (outcome.joined && "claimed" in outcome) {
    await deps.events.publish(outcome.claimed);
  } else if (outcome.joined) {
    const event: MemberJoined = {
      type: "grupo.MemberJoined",
      occurredAt: now,
      tripId: outcome.tripId,
      tripName: outcome.tripName,
      actorProfileId: profileId,
    };
    await deps.events.publish(event);
  }
  return { tripId: outcome.tripId };
}

/**
 * Rechazar una invitación personal la anula y avisa al organizador. Rechazar el enlace general
 * no cambia nada: solo cierra la pantalla.
 */
export async function declineInvitation(deps: InvitationDeps, token: string): Promise<void> {
  const now = deps.now();
  const invitation = await deps.repo.findInvitationByToken(token);
  if (!invitation) throw notFound();
  if (invitationState(invitation, now) !== "valid") throw expired();
  if (invitation.kind === "link") return;
  if (!(await deps.repo.markInvitationDeclined(invitation.id, now))) throw expired();

  const trip = await deps.trips.findById(invitation.tripId);
  const organizer = (await deps.repo.listActiveParticipants(invitation.tripId)).find(
    (p) => p.role === "organizer",
  );
  if (!trip || !organizer?.profileId) return;
  const event: InvitationDeclined = {
    type: "grupo.InvitationDeclined",
    occurredAt: now,
    tripId: invitation.tripId,
    tripName: trip.name,
    actorProfileId: null,
    organizerProfileId: organizer.profileId,
    inviteeName: invitation.inviteeName ?? "",
  };
  await deps.events.publish(event);
}
