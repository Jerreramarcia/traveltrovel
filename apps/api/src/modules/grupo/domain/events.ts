type GroupEventBase = {
  occurredAt: Date;
  tripId: string;
  tripName: string;
  actorProfileId: string | null;
};

export type MemberJoined = GroupEventBase & { type: "grupo.MemberJoined" };
export type MemberLeft = GroupEventBase & { type: "grupo.MemberLeft" };
export type OrganizerChanged = GroupEventBase & {
  type: "grupo.OrganizerChanged";
  newOrganizerProfileId: string;
};
export type RoleChanged = GroupEventBase & {
  type: "grupo.RoleChanged";
  targetProfileId: string;
  role: "organizer" | "traveler" | "spender" | "viewer";
};
export type InvitationDeclined = GroupEventBase & {
  type: "grupo.InvitationDeclined";
  organizerProfileId: string;
  inviteeName: string;
};

/** Una cuenta ocupó la ficha de una persona sin cuenta: se avisa al organizador. */
export type GuestClaimed = GroupEventBase & {
  type: "grupo.GuestClaimed";
  organizerProfileId: string;
  guestName: string;
  memberProfileId: string;
};

/**
 * Se deshizo la unión de una cuenta con una ficha sin cuenta: la cuenta recibe una fila nueva desde
 * ahora. Lo suyo privado de ese viaje (reservas privadas) se borra como si hubiera salido, pero no
 * es `MemberLeft`: sigue en el viaje y nadie tiene que recibir un «salió del viaje».
 */
export type GuestClaimUndone = GroupEventBase & {
  type: "grupo.GuestClaimUndone";
  memberProfileId: string;
};

export type GroupEvent =
  | MemberJoined
  | MemberLeft
  | OrganizerChanged
  | RoleChanged
  | InvitationDeclined
  | GuestClaimed
  | GuestClaimUndone;
