import type { DomainEvent } from "@app/shared";

export type ReviewDecision = "approved" | "rejected";

/** Un motivo de rechazo, con las paradas o medios afectados si el revisor los marcó. */
export type ReviewReason = { reason: string; stopIds?: string[]; mediaIds?: string[] };

/** La decisión de un revisor sobre una versión enviada. */
export type PlanReview = {
  id: string;
  planId: string;
  version: number;
  decision: ReviewDecision;
  reasons: ReviewReason[];
  note: string | null;
  reviewerProfileId: string;
  createdAt: Date;
  /** La decisión sobre «Plan probado», si la versión la pidió o el plan ya la tenía. */
  badgeDecision?: "granted" | "denied";
  /** El motivo de negarla o quitarla. */
  badgeReason?: string;
};

/** Se publica tras aprobar una versión: `notificaciones` avisa al autor. */
export type PlanApproved = DomainEvent & {
  type: "planes.PlanApproved";
  planId: string;
  planTitle: string;
  authorProfileId: string;
};

/** Se publica tras rechazar una versión: `notificaciones` avisa al autor. */
export type PlanRejected = DomainEvent & {
  type: "planes.PlanRejected";
  planId: string;
  planTitle: string;
  authorProfileId: string;
};

/** Se publica tras conceder «Plan probado» al aprobar: `notificaciones` avisa al autor. */
export type BadgeGranted = DomainEvent & {
  type: "planes.BadgeGranted";
  planId: string;
  planTitle: string;
  authorProfileId: string;
};

/**
 * Se publica tras negar «Plan probado» (o quitarla al aprobar una versión nueva): `notificaciones`
 * avisa al autor con el motivo, si lo hay.
 */
export type BadgeDenied = DomainEvent & {
  type: "planes.BadgeDenied";
  planId: string;
  planTitle: string;
  authorProfileId: string;
  reason: string | null;
};

export type PlanEvent = PlanApproved | PlanRejected | BadgeGranted | BadgeDenied;
