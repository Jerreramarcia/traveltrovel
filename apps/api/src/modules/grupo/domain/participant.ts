export type ParticipantRole = "organizer" | "traveler" | "spender" | "viewer" | "guest";
/** Roles de quien tiene cuenta: «guest» es una persona sin cuenta. */
export type MemberRole = Exclude<ParticipantRole, "guest">;

export type Participant = {
  id: string;
  tripId: string;
  /** `null` para las personas sin cuenta. */
  profileId: string | null;
  displayName: string;
  contact: string | null;
  role: ParticipantRole;
  /**
   * El nombre que tenía la ficha sin cuenta que esta cuenta ocupó (`null` si no ocupó ninguna).
   * Es lo que permite deshacer la unión.
   */
  claimedFromName: string | null;
  joinedAt: Date;
  /** Quien sale conserva su fila con la fecha de baja. */
  leftAt: Date | null;
};
