import type { GroupRepository, GuestClaim, Reactivation } from "../application/group-repository.js";
import { invitationState, type Invitation } from "../domain/invitation.js";
import type { Participant, ParticipantRole } from "../domain/participant.js";

type State = { participants: Map<string, Participant>; invitations: Map<string, Invitation> };

export class InMemoryGroupRepository implements GroupRepository {
  private state: State = { participants: new Map(), invitations: new Map() };

  findParticipant(id: string): Promise<Participant | null> {
    return Promise.resolve(this.state.participants.get(id) ?? null);
  }

  findParticipantByProfile(tripId: string, profileId: string): Promise<Participant | null> {
    const found = [...this.state.participants.values()].find(
      (p) => p.tripId === tripId && p.profileId === profileId,
    );
    return Promise.resolve(found ?? null);
  }

  listParticipants(tripId: string): Promise<Participant[]> {
    const list = [...this.state.participants.values()]
      .filter((p) => p.tripId === tripId)
      .sort((a, b) => a.joinedAt.getTime() - b.joinedAt.getTime() || a.id.localeCompare(b.id));
    return Promise.resolve(list);
  }

  listActiveParticipants(tripId: string): Promise<Participant[]> {
    const list = [...this.state.participants.values()]
      .filter((p) => p.tripId === tripId && p.leftAt === null)
      .sort((a, b) => a.joinedAt.getTime() - b.joinedAt.getTime() || a.id.localeCompare(b.id));
    return Promise.resolve(list);
  }

  listActiveParticipationsOf(profileId: string): Promise<Participant[]> {
    return Promise.resolve(
      [...this.state.participants.values()].filter(
        (p) => p.profileId === profileId && p.leftAt === null,
      ),
    );
  }

  listParticipationsOf(profileId: string): Promise<Participant[]> {
    return Promise.resolve(
      [...this.state.participants.values()]
        .filter((p) => p.profileId === profileId)
        .sort((a, b) => a.joinedAt.getTime() - b.joinedAt.getTime() || a.id.localeCompare(b.id)),
    );
  }

  insertParticipant(p: Participant): Promise<void> {
    if (this.state.participants.has(p.id)) {
      return Promise.reject(new Error("Participant id already exists"));
    }
    return this.putParticipant(p);
  }

  updateParticipant(p: Participant): Promise<void> {
    if (!this.state.participants.has(p.id)) {
      return Promise.reject(new Error("Participant does not exist"));
    }
    return this.putParticipant(p);
  }

  async markParticipantLeft(id: string, now: Date, fromRoles: ParticipantRole[]): Promise<boolean> {
    const p = this.state.participants.get(id);
    if (!p || p.leftAt !== null || !fromRoles.includes(p.role)) return false;
    await this.putParticipant({ ...p, leftAt: now });
    return true;
  }

  async updateParticipantRole(
    id: string,
    role: ParticipantRole,
    fromRoles: ParticipantRole[],
  ): Promise<boolean> {
    const p = this.state.participants.get(id);
    if (!p || p.leftAt !== null || !fromRoles.includes(p.role)) return false;
    await this.putParticipant({ ...p, role });
    return true;
  }

  claimGuest(id: string, claim: GuestClaim): Promise<boolean> {
    const p = this.state.participants.get(id);
    if (!p || p.profileId !== null || p.role !== "guest" || p.leftAt !== null) {
      return Promise.resolve(false);
    }
    return this.putParticipant({ ...p, ...claim }).then(() => true);
  }

  async releaseClaim(id: string): Promise<boolean> {
    const p = this.state.participants.get(id);
    if (!p || p.claimedFromName === null) return false;
    await this.putParticipant({
      ...p,
      profileId: null,
      role: "guest",
      displayName: p.claimedFromName,
      claimedFromName: null,
      leftAt: null,
    });
    return true;
  }

  anonymizeParticipant(id: string, displayName: string): Promise<void> {
    const p = this.state.participants.get(id);
    if (p) {
      this.state.participants.set(id, { ...p, displayName, contact: null, claimedFromName: null });
    }
    return Promise.resolve();
  }

  hasParticipants(tripId: string): Promise<boolean> {
    return Promise.resolve([...this.state.participants.values()].some((p) => p.tripId === tripId));
  }

  async reactivateParticipant(id: string, changes: Reactivation): Promise<boolean> {
    const p = this.state.participants.get(id);
    if (!p || p.leftAt === null) return false;
    await this.putParticipant({
      ...p,
      role: changes.role,
      displayName: changes.displayName,
      joinedAt: changes.now,
      leftAt: null,
    });
    return true;
  }

  deleteTripData(tripId: string): Promise<void> {
    for (const p of [...this.state.participants.values()]) {
      if (p.tripId === tripId) this.state.participants.delete(p.id);
    }
    for (const i of [...this.state.invitations.values()]) {
      if (i.tripId === tripId) this.state.invitations.delete(i.id);
    }
    return Promise.resolve();
  }

  findInvitationByToken(token: string): Promise<Invitation | null> {
    const found = [...this.state.invitations.values()].find((i) => i.token === token);
    return Promise.resolve(found ?? null);
  }

  findInvitationById(id: string): Promise<Invitation | null> {
    return Promise.resolve(this.state.invitations.get(id) ?? null);
  }

  findCurrentLink(tripId: string): Promise<Invitation | null> {
    const found = [...this.state.invitations.values()].find(
      (i) => i.tripId === tripId && i.kind === "link" && i.revokedAt === null,
    );
    return Promise.resolve(found ?? null);
  }

  listPendingPersonal(tripId: string, now: Date): Promise<Invitation[]> {
    const list = [...this.state.invitations.values()]
      .filter(
        (i) => i.tripId === tripId && i.kind === "personal" && invitationState(i, now) === "valid",
      )
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id));
    return Promise.resolve(list);
  }

  insertInvitation(i: Invitation): Promise<void> {
    if (this.state.invitations.has(i.id)) {
      return Promise.reject(new Error("Invitation id already exists"));
    }
    return this.putInvitation(i);
  }

  updateInvitation(i: Invitation): Promise<void> {
    if (!this.state.invitations.has(i.id)) {
      return Promise.reject(new Error("Invitation does not exist"));
    }
    return this.putInvitation(i);
  }

  markInvitationUsed(id: string, now: Date): Promise<boolean> {
    const inv = this.state.invitations.get(id);
    if (!inv || inv.usedAt !== null || inv.revokedAt !== null || inv.declinedAt !== null) {
      return Promise.resolve(false);
    }
    this.state.invitations.set(id, { ...inv, usedAt: now });
    return Promise.resolve(true);
  }

  markInvitationDeclined(id: string, now: Date): Promise<boolean> {
    const inv = this.state.invitations.get(id);
    if (!inv || inv.usedAt !== null || inv.revokedAt !== null || inv.declinedAt !== null) {
      return Promise.resolve(false);
    }
    this.state.invitations.set(id, { ...inv, declinedAt: now });
    return Promise.resolve(true);
  }

  revokeInvitationsCreatedBy(profileId: string, now: Date): Promise<void> {
    for (const inv of this.state.invitations.values()) {
      if (inv.createdBy === profileId && inv.revokedAt === null) {
        this.state.invitations.set(inv.id, { ...inv, revokedAt: now });
      }
    }
    return Promise.resolve();
  }

  listInvitationsCreatedBy(profileId: string): Promise<Invitation[]> {
    return Promise.resolve(
      [...this.state.invitations.values()]
        .filter((i) => i.createdBy === profileId)
        .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id)),
    );
  }

  /** Cola de transacciones: en memoria se ejecutan de una en una, como si fueran serializables. */
  private queue: Promise<unknown> = Promise.resolve();

  /**
   * Guarda una copia del estado y la restaura solo si `fn` lanza. Las transacciones esperan su
   * turno: si no, restaurar la copia de una desharía lo que otra confirmó entretanto. Dentro,
   * `fn` recibe un repositorio cuyo `withTransaction` no vuelve a la cola (evita esperarse a sí mismo).
   */
  withTransaction<T>(fn: (repo: GroupRepository) => Promise<T>): Promise<T> {
    const run = async (): Promise<T> => {
      const snapshot: State = {
        participants: new Map(this.state.participants),
        invitations: new Map(this.state.invitations),
      };
      const tx = Object.create(this) as InMemoryGroupRepository;
      tx.withTransaction = (inner) => inner(tx);
      try {
        return await fn(tx);
      } catch (error) {
        this.state = snapshot;
        throw error;
      }
    };
    const result = this.queue.then(run);
    this.queue = result.catch(() => undefined);
    return result;
  }

  /** Emula los índices únicos parciales de `participants`. */
  private putParticipant(p: Participant): Promise<void> {
    for (const other of this.state.participants.values()) {
      if (other.id === p.id || other.tripId !== p.tripId) continue;
      if (p.profileId !== null && other.profileId === p.profileId) {
        return Promise.reject(new Error("Participant already in the trip"));
      }
      if (
        p.role === "organizer" &&
        p.leftAt === null &&
        other.role === "organizer" &&
        other.leftAt === null
      ) {
        return Promise.reject(new Error("The trip already has an active organizer"));
      }
    }
    this.state.participants.set(p.id, p);
    return Promise.resolve();
  }

  /** Emula los índices únicos de `invitations`: token y un enlace general no revocado por viaje. */
  private putInvitation(i: Invitation): Promise<void> {
    for (const other of this.state.invitations.values()) {
      if (other.id === i.id) continue;
      if (other.token === i.token) return Promise.reject(new Error("Invitation token repeated"));
      if (
        i.kind === "link" &&
        i.revokedAt === null &&
        other.tripId === i.tripId &&
        other.kind === "link" &&
        other.revokedAt === null
      ) {
        return Promise.reject(new Error("The trip already has a general link"));
      }
    }
    this.state.invitations.set(i.id, i);
    return Promise.resolve();
  }
}
