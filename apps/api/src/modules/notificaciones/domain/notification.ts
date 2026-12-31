import type { Money } from "@app/shared";

export type NotificationType =
  | "member_joined"
  | "member_left"
  | "organizer_changed"
  | "role_changed"
  | "plan_changed"
  | "trip_deleted"
  | "invitation_declined"
  | "expense_added"
  | "payment_reminder"
  | "guest_claimed"
  | "plan_approved"
  | "plan_rejected"
  | "review_created"
  | "badge_granted"
  | "badge_denied"
  | "content_moderated"
  | "report_resolved"
  | "stop_notice"
  | "review_prompt"
  | "media_removed_account_deleted";

/**
 * Datos extra de algunos avisos (lo que lleva cada tipo, en `@app/contracts`). `amount` es una
 * suma: sin tope de entrada. `kind` es el subtipo (qué se retiró o qué cambió en una parada).
 */
export type NotificationDetail = {
  text: string | null;
  amount: Money | null;
  count: number | null;
  subjectName: string | null;
  kind: string | null;
  stopId: string | null;
  /** `stop_notice`: lo que escribió quien avisó, sin decir quién. */
  note: string | null;
};

/** Un detalle con solo lo dado; el resto, `null`. */
export const detailOf = (fields: Partial<NotificationDetail>): NotificationDetail => ({
  text: null,
  amount: null,
  count: null,
  subjectName: null,
  kind: null,
  stopId: null,
  note: null,
  ...fields,
});

/** Un aviso dentro de la app para una persona con cuenta. */
export type Notification = {
  id: string;
  recipientProfileId: string;
  type: NotificationType;
  tripId: string | null;
  /** El plan de los avisos de planes y de comunidad. */
  planId: string | null;
  /** El nombre del viaje o, en los avisos de planes y de comunidad, el título del plan o la lista. */
  tripName: string;
  actorProfileId: string | null;
  /** Se guarda tal cual al crear el aviso: no cambia si la persona cambia de nombre. */
  actorName: string | null;
  role: "traveler" | "spender" | "viewer" | null;
  detail: NotificationDetail | null;
  /** La cuenta cuyo nombre sale en `detail.subjectName`, para anonimizarlo; no se publica. */
  subjectProfileId: string | null;
  createdAt: Date;
  readAt: Date | null;
};

/** Los avisos de cambios del plan del mismo autor se agrupan dentro de esta ventana. */
export const PLAN_CHANGED_WINDOW_MINUTES = 30;

/** Cursor opaco: base64url de `createdAt|id`. */
export function encodeCursor(n: Pick<Notification, "createdAt" | "id">): string {
  return Buffer.from(`${n.createdAt.toISOString()}|${n.id}`, "utf8").toString("base64url");
}

export type Cursor = { createdAt: Date; id: string };

/** `null` si el cursor no es uno que generó `encodeCursor`. */
export function decodeCursor(raw: string): Cursor | null {
  const text = Buffer.from(raw, "base64url").toString("utf8");
  const [iso, id, ...rest] = text.split("|");
  if (!iso || !id || rest.length > 0) return null;
  const createdAt = new Date(iso);
  if (Number.isNaN(createdAt.getTime()) || createdAt.toISOString() !== iso) return null;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;
  return { createdAt, id };
}
