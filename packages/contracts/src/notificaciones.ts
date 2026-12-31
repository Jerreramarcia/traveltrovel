import { createRoute, z } from "@hono/zod-openapi";
import { ErrorResponseSchema } from "./errors.js";
import { InvitableRoleSchema } from "./grupo.js";
import { AggregateMoneySchema } from "./schemas.js";

export const NOTIFICATION_TYPES = [
  "member_joined",
  "member_left",
  "organizer_changed",
  "role_changed",
  "plan_changed",
  "trip_deleted",
  "invitation_declined",
  "expense_added",
  "payment_reminder",
  "guest_claimed",
  "plan_approved",
  "plan_rejected",
  "review_created",
  "badge_granted",
  "badge_denied",
  "content_moderated",
  "report_resolved",
  "stop_notice",
  "review_prompt",
  "media_removed_account_deleted",
] as const;

export const NOTIFICATION_PAGE_SIZE = 30;

/**
 * Datos extra de algunos avisos; null en el resto:
 * - gastos y fichas: `text` (el gasto), `amount`, `count` y `subjectName`;
 * - `badge_denied`: `text`, el motivo (o null);
 * - `content_moderated`: `kind`, lo retirado (`plan`, `plan_media`, `review`, `list` o
 *   `badge`), y `text`, la norma (`COMMUNITY_RULES`);
 * - `stop_notice`: `kind`, qué cambió (`STOP_NOTICE_KINDS`), `text`, el nombre de la parada,
 *   `stopId` y `note`, lo que escribió quien avisó (o null; nunca quién fue);
 * - `media_removed_account_deleted`: `count`, cuántas fotos se quitaron.
 */
export const NotificationDetailSchema = z
  .object({
    text: z.string().nullable(),
    // Agregado: el importe de un recordatorio sale de saldos sumados, no de la entrada de un usuario.
    amount: z.union([AggregateMoneySchema, z.null()]),
    count: z.number().int().nullable(),
    subjectName: z.string().nullable(),
    kind: z.string().nullable(),
    stopId: z.uuid().nullable(),
    note: z.string().nullable(),
  })
  .openapi("NotificationDetail");

export const NotificationSchema = z
  .object({
    id: z.uuid(),
    type: z.enum(NOTIFICATION_TYPES),
    tripId: z.uuid().nullable(),
    /** El plan de los avisos de planes y de comunidad; null en el resto. */
    planId: z.uuid().nullable(),
    /** El nombre del viaje o, en los avisos de planes y de comunidad, el título del plan o de la lista. */
    tripName: z.string(),
    actorName: z.string().nullable(),
    // Unión y no `.nullable()`: con `.nullable()` sobre el componente `InvitableRole` sale
    // `allOf` y el tipo generado pierde el null.
    role: z.union([InvitableRoleSchema, z.null()]),
    detail: z.union([NotificationDetailSchema, z.null()]),
    createdAt: z.iso.datetime(),
    read: z.boolean(),
  })
  .openapi("Notification");
export type Notification = z.infer<typeof NotificationSchema>;

export const NotificationPageSchema = z
  .object({ items: z.array(NotificationSchema), nextCursor: z.string().nullable() })
  .openapi("NotificationPage");
export type NotificationPage = z.infer<typeof NotificationPageSchema>;

export const NotificationCursorQuerySchema = z.object({ cursor: z.string().min(1).optional() });
/** Hasta qué aviso marcar: el `createdAt` del más nuevo que se ha visto. Sin él, todos. */
export const MarkReadQuerySchema = z.object({ upTo: z.iso.datetime().optional() });
export const UnreadCountSchema = z
  .object({ count: z.number().int().min(0) })
  .openapi("UnreadCount");

const bearer = [{ bearerAuth: [] }];
const errorContent = { "application/json": { schema: ErrorResponseSchema } };
const unauthenticated = { content: errorContent, description: "Sin sesión válida" };

export const listNotificationsRoute = createRoute({
  method: "get",
  path: "/v1/notificaciones",
  security: bearer,
  request: { query: NotificationCursorQuerySchema },
  responses: {
    200: {
      content: { "application/json": { schema: NotificationPageSchema } },
      description: "Página de 30, de la más nueva a la más antigua",
    },
    400: { content: errorContent, description: "Cursor inválido" },
    401: unauthenticated,
  },
});

export const unreadCountRoute = createRoute({
  method: "get",
  path: "/v1/notificaciones/sin-leer",
  security: bearer,
  responses: {
    200: {
      content: { "application/json": { schema: UnreadCountSchema } },
      description: "Notificaciones sin leer",
    },
    401: unauthenticated,
  },
});

export const markReadRoute = createRoute({
  method: "post",
  path: "/v1/notificaciones/leidas",
  security: bearer,
  request: { query: MarkReadQuerySchema },
  responses: {
    204: { description: "Marcadas como leídas todas, o las creadas hasta `upTo` incluido" },
    400: { content: errorContent, description: "`upTo` inválido" },
    401: unauthenticated,
  },
});
