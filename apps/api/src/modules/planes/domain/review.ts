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

export type PlanEvent = PlanApproved | PlanRejected;
