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

export type GroupEvent =
  MemberJoined | MemberLeft | OrganizerChanged | RoleChanged | InvitationDeclined | GuestClaimed;
