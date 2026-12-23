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

export type GroupEvent =
  MemberJoined | MemberLeft | OrganizerChanged | RoleChanged | InvitationDeclined;
