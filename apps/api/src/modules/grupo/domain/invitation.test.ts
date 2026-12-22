import { describe, expect, it } from "vitest";
import { firstName, invitationState, newInvitationToken, type Invitation } from "./invitation.js";

const CREATED = new Date("2026-12-20T10:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;

const invitation = (overrides: Partial<Invitation> = {}): Invitation => ({
  id: "i1",
  tripId: "t1",
  kind: "link",
  role: "traveler",
  inviteeName: null,
  token: "AAAAAAAAAAAAAAAAAAAAAA",
  createdBy: "p1",
  createdAt: CREATED,
  expiresAt: new Date(CREATED.getTime() + 7 * DAY),
  revokedAt: null,
  usedAt: null,
  declinedAt: null,
  ...overrides,
});

describe("invitationState", () => {
  it("is valid at 6 days and 23 hours", () => {
    const now = new Date(CREATED.getTime() + 6 * DAY + 23 * 60 * 60 * 1000);
    expect(invitationState(invitation(), now)).toBe("valid");
  });

  it("is expired exactly at 7 days", () => {
    expect(invitationState(invitation(), new Date(CREATED.getTime() + 7 * DAY))).toBe("expired");
  });

  it("revoked wins over expired", () => {
    const inv = invitation({ revokedAt: CREATED });
    expect(invitationState(inv, new Date(CREATED.getTime() + 8 * DAY))).toBe("revoked");
  });

  it("used wins over declined and expired; declined wins over expired", () => {
    const late = new Date(CREATED.getTime() + 8 * DAY);
    expect(invitationState(invitation({ usedAt: CREATED, declinedAt: CREATED }), late)).toBe(
      "used",
    );
    expect(invitationState(invitation({ declinedAt: CREATED }), late)).toBe("declined");
  });
});

describe("newInvitationToken", () => {
  it("encodes 16 bytes as 22 base64url characters", () => {
    expect(newInvitationToken(() => new Uint8Array(16))).toBe("AAAAAAAAAAAAAAAAAAAAAA");
    const token = newInvitationToken(() => new Uint8Array(16).fill(255));
    expect(token).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(token).toBe("_____________________w");
  });
});

describe("firstName", () => {
  it("returns the first word", () => {
    expect(firstName("  Ana  María ")).toBe("Ana");
  });
});
