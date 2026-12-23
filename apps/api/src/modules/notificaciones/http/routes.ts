import { listNotificationsRoute, markReadRoute, unreadCountRoute } from "@app/contracts";
import type { OpenAPIHono } from "@hono/zod-openapi";
import type { Context, MiddlewareHandler } from "hono";
import {
  requireAuth,
  type AuthenticatedUser,
  type AuthVariables,
} from "../../../platform/auth-middleware.js";
import type { DataExportRegistry } from "../../../platform/data-export.js";
import type { EventBus } from "../../../platform/events.js";
import type { Logger } from "../../../platform/observability.js";
import type { AuthProvider } from "../../identidad/index.js";
import {
  currentProfile,
  requireProfile,
  type EnsureProfileDeps,
  type Profile,
} from "../../perfil/index.js";
import { registerNotificationsExport } from "../application/export.js";
import type { NotificationRepository } from "../application/notification-repository.js";
import { registerNotificationSubscribers } from "../application/subscribers.js";
import { listNotifications, markAllRead, unreadCount } from "../application/use-cases.js";
import type { Notification } from "../domain/notification.js";

export type NotificacionesRoutesDeps = {
  repo: NotificationRepository;
  /** Los miembros activos con cuenta de un viaje (en `app.ts`, sobre `GroupRepository`). */
  activeMembers(tripId: string): Promise<string[]>;
  /** El nombre de una persona con cuenta (sale de `perfil`). */
  profileName(profileId: string): Promise<string>;
  events: EventBus;
  /** Aquí registra `notificaciones` su sección de la descarga de datos. */
  dataExport: DataExportRegistry;
  logger: Pick<Logger, "error">;
  /** Para `requireAuth`: verifica el token de acceso. */
  auth: AuthProvider;
  /** Para `requireProfile`. */
  profileDeps: EnsureProfileDeps;
  newId(): string;
  now(): Date;
};

export function registerNotificacionesRoutes(
  app: OpenAPIHono,
  deps: NotificacionesRoutesDeps,
): void {
  registerNotificationsExport(deps.dataExport, { repo: deps.repo });
  registerNotificationSubscribers(deps.events, deps);

  const verify = async (token: string): Promise<AuthenticatedUser | null> => {
    const result = await deps.auth.verifyAccessToken(token);
    return result.ok
      ? {
          authId: result.value.authId,
          email: result.value.email,
          emailVerified: result.value.emailVerified,
        }
      : null;
  };
  const auth = requireAuth(verify);
  const profile = requireProfile(deps.profileDeps);
  const signedIn: MiddlewareHandler<{ Variables: AuthVariables }> = async (c, next) => {
    if ((currentProfile(c) as Profile | undefined) !== undefined) {
      await next();
      return;
    }
    await auth(c, async () => {
      // `requireProfile` va detrás de `requireAuth`, que acaba de dejar `c.var.user`.
      await profile(c as unknown as Parameters<typeof profile>[0], next);
    });
  };
  app.use("/v1/notificaciones", signedIn);
  app.use("/v1/notificaciones/*", signedIn);

  const me = (c: Context) => currentProfile(c).id;
  const view = (n: Notification) => ({
    id: n.id,
    type: n.type,
    tripId: n.tripId,
    tripName: n.tripName,
    actorName: n.actorName,
    role: n.role,
    createdAt: n.createdAt.toISOString(),
    read: n.readAt !== null,
  });

  app.openapi(listNotificationsRoute, async (c) => {
    const { cursor } = c.req.valid("query");
    const page = await listNotifications(deps, me(c), cursor);
    return c.json({ items: page.items.map(view), nextCursor: page.nextCursor }, 200);
  });

  app.openapi(unreadCountRoute, async (c) =>
    c.json({ count: await unreadCount(deps, me(c)) }, 200),
  );

  app.openapi(markReadRoute, async (c) => {
    const { upTo } = c.req.valid("query");
    await markAllRead(deps, me(c), upTo === undefined ? undefined : new Date(upTo));
    return c.body(null, 204);
  });
}
