import type { Invitation } from "../domain/invitation.js";
import type { MemberRole, Participant, ParticipantRole } from "../domain/participant.js";

/** Lo que cambia al volver a entrar quien salió. */
export type Reactivation = { role: MemberRole; displayName: string; now: Date };

/** Lo que cambia al ocupar una cuenta la ficha de una persona sin cuenta. */
export type GuestClaim = {
  profileId: string;
  role: MemberRole;
  displayName: string;
  /** El nombre que tenía la ficha. */
  claimedFromName: string;
};

export interface GroupRepository {
  // Participantes
  findParticipant(id: string): Promise<Participant | null>;
  /** Incluye a quien salió: la unicidad de `profileId` por viaje no se pierde al salir. */
  findParticipantByProfile(tripId: string, profileId: string): Promise<Participant | null>;
  /** Todos los del viaje, también quien salió, por `joinedAt` ascendente. */
  listParticipants(tripId: string): Promise<Participant[]>;
  /** Solo los que no han salido, por `joinedAt` ascendente. */
  listActiveParticipants(tripId: string): Promise<Participant[]>;
  /** Las participaciones activas de una persona, en cualquier viaje. */
  listActiveParticipationsOf(profileId: string): Promise<Participant[]>;
  /** Todas las participaciones de una persona, también las de los viajes de los que salió. */
  listParticipationsOf(profileId: string): Promise<Participant[]>;
  /** Lanza si repite (`tripId`, `profileId`) o si hay ya un organizador activo en el viaje. */
  insertParticipant(p: Participant): Promise<void>;
  /**
   * Sustituye todos los campos. Mismas restricciones que `insertParticipant`. Escribe lo que se
   * leyó antes, sin bloqueo: para salir o cambiar de rol hay que usar las actualizaciones
   * condicionales de abajo.
   */
  updateParticipant(p: Participant): Promise<void>;
  /**
   * Pone `leftAt` solo si el participante sigue activo y tiene uno de `fromRoles` (actualización
   * condicional). `false` si no tocó nada: ya había salido, su rol cambió o no existe.
   */
  markParticipantLeft(id: string, now: Date, fromRoles: ParticipantRole[]): Promise<boolean>;
  /**
   * Cambia el rol solo si el participante sigue activo y tiene uno de `fromRoles`: nunca devuelve
   * al viaje a quien salió. Lanza si nombraría a un segundo organizador activo.
   */
  updateParticipantRole(
    id: string,
    role: ParticipantRole,
    fromRoles: ParticipantRole[],
  ): Promise<boolean>;
  /**
   * La ficha pasa a la cuenta (misma fila, mismo id) solo si sigue siendo una persona sin cuenta
   * activa (actualización condicional: `profile_id IS NULL AND role = 'guest' AND left_at IS NULL`).
   * `false` si no tocó nada: ya la ocupó otra cuenta, salió o no existe. Lanza si la cuenta ya tiene
   * fila en el viaje.
   */
  claimGuest(id: string, claim: GuestClaim): Promise<boolean>;
  /**
   * Devuelve la ficha a persona sin cuenta (sin `profileId`, rol guest, con el nombre de
   * `claimedFromName`, sin `claimedFromName` y activa) solo si tiene `claimedFromName`
   * (actualización condicional). `false` si no tocó nada.
   */
  releaseClaim(id: string): Promise<boolean>;
  /** Cambia el nombre y borra el contacto y `claimedFromName`, esté activo o no. */
  anonymizeParticipant(id: string, displayName: string): Promise<void>;
  /** Si el viaje tiene alguna fila de participante, también de quien salió. */
  hasParticipants(tripId: string): Promise<boolean>;
  /**
   * Vuelve a activar a quien salió (`leftAt` a `null`, `joinedAt` a `now`) solo si seguía fuera
   * (actualización condicional). `false` si no tocó nada: ya estaba activo o no existe.
   */
  reactivateParticipant(id: string, changes: Reactivation): Promise<boolean>;
  /** Borra los participantes y las invitaciones del viaje. */
  deleteTripData(tripId: string): Promise<void>;

  // Invitaciones
  findInvitationByToken(token: string): Promise<Invitation | null>;
  findInvitationById(id: string): Promise<Invitation | null>;
  /** El enlace general no revocado del viaje (puede estar caducado). */
  findCurrentLink(tripId: string): Promise<Invitation | null>;
  /** Invitaciones personales válidas en `now`. */
  listPendingPersonal(tripId: string, now: Date): Promise<Invitation[]>;
  /** Lanza si repite el token o si ya hay un enlace general no revocado en el viaje. */
  insertInvitation(i: Invitation): Promise<void>;
  updateInvitation(i: Invitation): Promise<void>;
  /**
   * Marca la invitación como usada solo si no estaba usada, revocada ni rechazada
   * (actualización condicional). `false` si no tocó nada.
   */
  markInvitationUsed(id: string, now: Date): Promise<boolean>;
  /** Como `markInvitationUsed`, pero pone `declinedAt`: rechazar y aceptar a la vez no se pisan. */
  markInvitationDeclined(id: string, now: Date): Promise<boolean>;
  /** Revoca las invitaciones no revocadas creadas por esa persona. */
  revokeInvitationsCreatedBy(profileId: string, now: Date): Promise<void>;
  /** Todas las invitaciones que creó esa persona, en cualquier estado. */
  listInvitationsCreatedBy(profileId: string): Promise<Invitation[]>;

  /** Ejecuta `fn` en una sola transacción; dentro hay que usar el repositorio recibido. */
  withTransaction<T>(fn: (repo: GroupRepository) => Promise<T>): Promise<T>;
}
