import { and, asc, eq, gt, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type { GroupRepository, GuestClaim, Reactivation } from "../application/group-repository.js";
import type { Invitation } from "../domain/invitation.js";
import type { Participant, ParticipantRole } from "../domain/participant.js";
import { invitations, participants } from "./schema.js";

type ParticipantRow = typeof participants.$inferSelect;
type InvitationRow = typeof invitations.$inferSelect;

/** La base o una transacción de ella: comparten la API (dentro de una, `transaction` abre un savepoint). */
type Database =
  PostgresJsDatabase | Parameters<Parameters<PostgresJsDatabase["transaction"]>[0]>[0];

// Las columnas de rol son `text`: los valores válidos los garantiza la capa de aplicación.
const toParticipant = (row: ParticipantRow): Participant => ({
  id: row.id,
  tripId: row.tripId,
  profileId: row.profileId,
  displayName: row.displayName,
  contact: row.contact,
  role: row.role as Participant["role"],
  claimedFromName: row.claimedFromName,
  joinedAt: row.joinedAt,
  leftAt: row.leftAt,
});

const fromParticipant = (p: Participant): typeof participants.$inferInsert => ({
  id: p.id,
  tripId: p.tripId,
  profileId: p.profileId,
  displayName: p.displayName,
  contact: p.contact,
  role: p.role,
  claimedFromName: p.claimedFromName,
  joinedAt: p.joinedAt,
  leftAt: p.leftAt,
});

const toInvitation = (row: InvitationRow): Invitation => ({
  id: row.id,
  tripId: row.tripId,
  kind: row.kind as Invitation["kind"],
  role: row.role as Invitation["role"],
  inviteeName: row.inviteeName,
  token: row.token,
  createdBy: row.createdBy,
  createdAt: row.createdAt,
  expiresAt: row.expiresAt,
  revokedAt: row.revokedAt,
  usedAt: row.usedAt,
  declinedAt: row.declinedAt,
});

const fromInvitation = (i: Invitation): typeof invitations.$inferInsert => ({
  id: i.id,
  tripId: i.tripId,
  kind: i.kind,
  role: i.role,
  inviteeName: i.inviteeName,
  token: i.token,
  createdBy: i.createdBy,
  createdAt: i.createdAt,
  expiresAt: i.expiresAt,
  revokedAt: i.revokedAt,
  usedAt: i.usedAt,
  declinedAt: i.declinedAt,
});

export class DrizzleGroupRepository implements GroupRepository {
  constructor(private readonly db: Database) {}

  async findParticipant(id: string): Promise<Participant | null> {
    const rows = await this.db.select().from(participants).where(eq(participants.id, id)).limit(1);
    return rows[0] ? toParticipant(rows[0]) : null;
  }

  async findParticipantByProfile(tripId: string, profileId: string): Promise<Participant | null> {
    const rows = await this.db
      .select()
      .from(participants)
      .where(and(eq(participants.tripId, tripId), eq(participants.profileId, profileId)))
      .limit(1);
    return rows[0] ? toParticipant(rows[0]) : null;
  }

  async listParticipants(tripId: string): Promise<Participant[]> {
    const rows = await this.db
      .select()
      .from(participants)
      .where(eq(participants.tripId, tripId))
      .orderBy(asc(participants.joinedAt), asc(participants.id));
    return rows.map(toParticipant);
  }

  async listActiveParticipants(tripId: string): Promise<Participant[]> {
    const rows = await this.db
      .select()
      .from(participants)
      .where(and(eq(participants.tripId, tripId), isNull(participants.leftAt)))
      .orderBy(asc(participants.joinedAt), asc(participants.id));
    return rows.map(toParticipant);
  }

  async listActiveParticipationsOf(profileId: string): Promise<Participant[]> {
    const rows = await this.db
      .select()
      .from(participants)
      .where(and(eq(participants.profileId, profileId), isNull(participants.leftAt)));
    return rows.map(toParticipant);
  }

  async listParticipationsOf(profileId: string): Promise<Participant[]> {
    const rows = await this.db
      .select()
      .from(participants)
      .where(eq(participants.profileId, profileId))
      .orderBy(asc(participants.joinedAt), asc(participants.id));
    return rows.map(toParticipant);
  }

  async insertParticipant(p: Participant): Promise<void> {
    await this.db.insert(participants).values(fromParticipant(p));
  }

  async updateParticipant(p: Participant): Promise<void> {
    const rows = await this.db
      .update(participants)
      .set(fromParticipant(p))
      .where(eq(participants.id, p.id))
      .returning({ id: participants.id });
    // Igual que el repositorio en memoria: actualizar lo que no existe es un error, no un no-op.
    if (rows.length === 0) throw new Error("Participant does not exist");
  }

  async markParticipantLeft(id: string, now: Date, fromRoles: ParticipantRole[]): Promise<boolean> {
    // Condicional: dos salidas a la vez se ponen en fila por el bloqueo de la fila y la segunda,
    // al reevaluar el WHERE, ya no toca nada.
    const rows = await this.db
      .update(participants)
      .set({ leftAt: now })
      .where(
        and(
          eq(participants.id, id),
          isNull(participants.leftAt),
          inArray(participants.role, fromRoles),
        ),
      )
      .returning({ id: participants.id });
    return rows.length > 0;
  }

  async updateParticipantRole(
    id: string,
    role: ParticipantRole,
    fromRoles: ParticipantRole[],
  ): Promise<boolean> {
    const rows = await this.db
      .update(participants)
      .set({ role })
      .where(
        and(
          eq(participants.id, id),
          isNull(participants.leftAt),
          inArray(participants.role, fromRoles),
        ),
      )
      .returning({ id: participants.id });
    return rows.length > 0;
  }

  async claimGuest(id: string, claim: GuestClaim): Promise<boolean> {
    // Condicional: de dos ocupaciones a la vez, la segunda espera a la primera y no toca nada.
    const rows = await this.db
      .update(participants)
      .set(claim)
      .where(
        and(
          eq(participants.id, id),
          isNull(participants.profileId),
          eq(participants.role, "guest"),
          isNull(participants.leftAt),
        ),
      )
      .returning({ id: participants.id });
    return rows.length > 0;
  }

  async releaseClaim(id: string): Promise<boolean> {
    const rows = await this.db
      .update(participants)
      .set({
        profileId: null,
        role: "guest",
        displayName: sql`${participants.claimedFromName}`,
        claimedFromName: null,
        leftAt: null,
      })
      .where(and(eq(participants.id, id), isNotNull(participants.claimedFromName)))
      .returning({ id: participants.id });
    return rows.length > 0;
  }

  async anonymizeParticipant(id: string, displayName: string): Promise<void> {
    await this.db
      .update(participants)
      .set({ displayName, contact: null, claimedFromName: null })
      .where(eq(participants.id, id));
  }

  async hasParticipants(tripId: string): Promise<boolean> {
    const rows = await this.db
      .select({ id: participants.id })
      .from(participants)
      .where(eq(participants.tripId, tripId))
      .limit(1);
    return rows.length > 0;
  }

  async reactivateParticipant(id: string, changes: Reactivation): Promise<boolean> {
    // Condicional: de dos reactivaciones a la vez, la segunda espera a la primera y no toca nada.
    const rows = await this.db
      .update(participants)
      .set({
        role: changes.role,
        displayName: changes.displayName,
        joinedAt: changes.now,
        leftAt: null,
      })
      .where(and(eq(participants.id, id), isNotNull(participants.leftAt)))
      .returning({ id: participants.id });
    return rows.length > 0;
  }

  async deleteTripData(tripId: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.delete(participants).where(eq(participants.tripId, tripId));
      await tx.delete(invitations).where(eq(invitations.tripId, tripId));
    });
  }

  async findInvitationByToken(token: string): Promise<Invitation | null> {
    const rows = await this.db
      .select()
      .from(invitations)
      .where(eq(invitations.token, token))
      .limit(1);
    return rows[0] ? toInvitation(rows[0]) : null;
  }

  async findInvitationById(id: string): Promise<Invitation | null> {
    const rows = await this.db.select().from(invitations).where(eq(invitations.id, id)).limit(1);
    return rows[0] ? toInvitation(rows[0]) : null;
  }

  async findCurrentLink(tripId: string): Promise<Invitation | null> {
    const rows = await this.db
      .select()
      .from(invitations)
      .where(
        and(
          eq(invitations.tripId, tripId),
          eq(invitations.kind, "link"),
          isNull(invitations.revokedAt),
        ),
      )
      .limit(1);
    return rows[0] ? toInvitation(rows[0]) : null;
  }

  async listPendingPersonal(tripId: string, now: Date): Promise<Invitation[]> {
    const rows = await this.db
      .select()
      .from(invitations)
      .where(
        and(
          eq(invitations.tripId, tripId),
          eq(invitations.kind, "personal"),
          isNull(invitations.revokedAt),
          isNull(invitations.usedAt),
          isNull(invitations.declinedAt),
          gt(invitations.expiresAt, now),
        ),
      )
      .orderBy(asc(invitations.createdAt), asc(invitations.id));
    return rows.map(toInvitation);
  }

  async insertInvitation(i: Invitation): Promise<void> {
    await this.db.insert(invitations).values(fromInvitation(i));
  }

  async updateInvitation(i: Invitation): Promise<void> {
    const rows = await this.db
      .update(invitations)
      .set(fromInvitation(i))
      .where(eq(invitations.id, i.id))
      .returning({ id: invitations.id });
    if (rows.length === 0) throw new Error("Invitation does not exist");
  }

  async markInvitationUsed(id: string, now: Date): Promise<boolean> {
    const rows = await this.db
      .update(invitations)
      .set({ usedAt: now })
      .where(
        and(
          eq(invitations.id, id),
          isNull(invitations.usedAt),
          isNull(invitations.revokedAt),
          isNull(invitations.declinedAt),
        ),
      )
      .returning({ id: invitations.id });
    return rows.length > 0;
  }

  async markInvitationDeclined(id: string, now: Date): Promise<boolean> {
    const rows = await this.db
      .update(invitations)
      .set({ declinedAt: now })
      .where(
        and(
          eq(invitations.id, id),
          isNull(invitations.usedAt),
          isNull(invitations.revokedAt),
          isNull(invitations.declinedAt),
        ),
      )
      .returning({ id: invitations.id });
    return rows.length > 0;
  }

  async revokeInvitationsCreatedBy(profileId: string, now: Date): Promise<void> {
    await this.db
      .update(invitations)
      .set({ revokedAt: now })
      .where(and(eq(invitations.createdBy, profileId), isNull(invitations.revokedAt)));
  }

  async listInvitationsCreatedBy(profileId: string): Promise<Invitation[]> {
    const rows = await this.db
      .select()
      .from(invitations)
      .where(eq(invitations.createdBy, profileId))
      .orderBy(asc(invitations.createdAt), asc(invitations.id));
    return rows.map(toInvitation);
  }

  withTransaction<T>(fn: (repo: GroupRepository) => Promise<T>): Promise<T> {
    return this.db.transaction((tx) => fn(new DrizzleGroupRepository(tx)));
  }
}
