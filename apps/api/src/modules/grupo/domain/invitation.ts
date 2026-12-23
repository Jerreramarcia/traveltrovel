export const INVITATION_TTL_DAYS = 7;

export type Invitation = {
  id: string;
  tripId: string;
  kind: "link" | "personal";
  role: "traveler" | "spender" | "viewer";
  inviteeName: string | null;
  token: string;
  createdBy: string;
  createdAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
  usedAt: Date | null;
  declinedAt: Date | null;
};

export type InvitationState = "valid" | "expired" | "revoked" | "used" | "declined";

/** Por prioridad: revocada, usada, rechazada y, por último, caducada (`now >= expiresAt`). */
export function invitationState(inv: Invitation, now: Date): InvitationState {
  if (inv.revokedAt !== null) return "revoked";
  if (inv.usedAt !== null) return "used";
  if (inv.declinedAt !== null) return "declined";
  if (now.getTime() >= inv.expiresAt.getTime()) return "expired";
  return "valid";
}

/** 16 bytes aleatorios en base64url sin relleno: 22 caracteres. */
export function newInvitationToken(randomBytes: (n: number) => Uint8Array): string {
  const bytes = randomBytes(16);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

/** La primera palabra del nombre, sin espacios a los lados. */
export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? "";
}
