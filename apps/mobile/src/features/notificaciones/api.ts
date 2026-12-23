import type { paths } from "@app/contracts/client";
import { getApiClient } from "../../lib/api";
import { guarded } from "../../lib/apiResult";

// Avisos dentro de la app (grupo y plan de los viajes). Ninguna llamada lanza: devuelven
// `ApiResult`. Nunca se registra lo que viaja (nombres de personas o de viajes).

type Json<T> = T extends { content: { "application/json": infer B } } ? B : never;

export type NotificationPage = Json<paths["/v1/notificaciones"]["get"]["responses"][200]>;
export type AppNotification = NotificationPage["items"][number];
export type NotificationType = AppNotification["type"];
export type UnreadCount = Json<paths["/v1/notificaciones/sin-leer"]["get"]["responses"][200]>;

/** Página de 30, de la más nueva a la más antigua. `cursor` es el `nextCursor` de la anterior. */
export const listNotifications = async (cursor: string | null) =>
  await guarded(
    async () =>
      await getApiClient().GET("/v1/notificaciones", {
        params: { query: cursor === null ? {} : { cursor } },
      }),
  );

export const getUnreadCount = async () =>
  await guarded(async () => await getApiClient().GET("/v1/notificaciones/sin-leer"));

/**
 * Marca como leídas las creadas hasta `upTo` (el `createdAt` del aviso más nuevo que se ha visto):
 * las que lleguen mientras tanto siguen sin leer.
 */
export const markReadUpTo = async (upTo: string) =>
  await guarded<undefined>(
    async () =>
      await getApiClient().POST("/v1/notificaciones/leidas", { params: { query: { upTo } } }),
  );
