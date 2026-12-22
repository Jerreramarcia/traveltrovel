import {
  acceptInvitationRoute,
  cancelInvitationRoute,
  createPersonalInvitationRoute,
  declineInvitationRoute,
  listInvitationsRoute,
  previewInvitationRoute,
  putInvitationLinkRoute,
  regenerateInvitationLinkRoute,
  type Invitation as InvitationResponse,
} from "@app/contracts";
import { DomainError } from "@app/shared";
import type { OpenAPIHono } from "@hono/zod-openapi";
import type { Context, MiddlewareHandler } from "hono";
import {
  requireAuth,
  type AuthenticatedUser,
  type AuthVariables,
} from "../../../platform/auth-middleware.js";
import type { EventBus } from "../../../platform/events.js";
import type { RateLimiter } from "../../../platform/rate-limit.js";
import type { AuthProvider } from "../../identidad/index.js";
import {
  currentProfile,
  requireProfile,
  type EnsureProfileDeps,
  type Profile,
} from "../../perfil/index.js";
import type { TripMembership, TripRepository } from "../../viajes/index.js";
import type { Invitation } from "../domain/invitation.js";
import type { GroupRepository } from "../application/group-repository.js";
import {
  acceptInvitation,
  cancelInvitation,
  createPersonalInvitation,
  declineInvitation,
  listInvitations,
  previewInvitation,
  regenerateLinkInvitation,
  upsertLinkInvitation,
  type InvitationDeps,
} from "../application/invitation-use-cases.js";

/**
 * Límites de las invitaciones. Cada uno debe escalar (`scaledLimit`) a un binding de
 * `RATE_LIMIT_BINDINGS`: 30 y 5 por 60 s ya existen.
 * - `invitationPreviewPerIp`: la vista previa pública y rechazar (las dos sin sesión), por IP.
 * - `invitationAcceptPerProfile`: aceptar, por perfil.
 * - `invitationCreatePerProfile`: crear o cambiar el enlace, regenerarlo y crear invitaciones
 *   personales, por perfil (comparten el cupo).
 */
export const GRUPO_RATE_POLICIES = {
  invitationPreviewPerIp: { limit: 30, windowSeconds: 60 },
  invitationAcceptPerProfile: { limit: 5, windowSeconds: 60 },
  invitationCreatePerProfile: { limit: 5, windowSeconds: 60 },
} as const;

export type GrupoRoutesDeps = {
  repo: GroupRepository;
  /** Viajes de `viajes`: nombre, fechas y acceso por rol (con `membership`). */
  trips: TripRepository;
  membership: TripMembership;
  /** El nombre de una persona con cuenta (sale de `perfil`). */
  profileName(profileId: string): Promise<string>;
  events: EventBus;
  rateLimiter: RateLimiter;
  /** Para `requireAuth`: verifica el token de acceso. */
  auth: AuthProvider;
  /** Para `requireProfile`. */
  profileDeps: EnsureProfileDeps;
  /** Base de la web mínima, sin barra final: el enlace es `<base>/i/<token>`. */
  inviteBaseUrl: string;
  newId(): string;
  newToken(): string;
  now(): Date;
};

const clientIp = (c: Context) => c.req.header("cf-connecting-ip") ?? "unknown";

export function registerGrupoRoutes(app: OpenAPIHono, deps: GrupoRoutesDeps): void {
  // Las dependencias de las rutas incluyen las de los casos de uso.
  const useCaseDeps: InvitationDeps = deps;

  const invitationOf = (i: Invitation): InvitationResponse => ({
    id: i.id,
    kind: i.kind,
    role: i.role,
    inviteeName: i.inviteeName,
    url: `${deps.inviteBaseUrl}/i/${i.token}`,
    expiresAt: i.expiresAt.toISOString(),
  });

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
  /**
   * Sesión y perfil. En `/v1/viajes/*` ya los deja el middleware de `viajes`: si están, no se
   * repite el trabajo; si no (otro orden de registro), se piden aquí igualmente.
   */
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
  app.use("/v1/viajes/:tripId/invitaciones", signedIn);
  app.use("/v1/viajes/:tripId/invitaciones/*", signedIn);
  app.use("/v1/invitaciones/:token/aceptar", signedIn);

  async function allow(
    key: string,
    policy: { limit: number; windowSeconds: number },
  ): Promise<void> {
    const { allowed } = await deps.rateLimiter.hit(key, policy.limit, policy.windowSeconds);
    if (!allowed) throw new DomainError("RATE_LIMITED", "Demasiadas peticiones", 429);
  }
  const allowCreate = (profileId: string) =>
    allow(`invitaciones:crear:${profileId}`, GRUPO_RATE_POLICIES.invitationCreatePerProfile);

  app.openapi(listInvitationsRoute, async (c) => {
    const { tripId } = c.req.valid("param");
    const { link, pending } = await listInvitations(useCaseDeps, currentProfile(c).id, tripId);
    return c.json({ link: link && invitationOf(link), pending: pending.map(invitationOf) }, 200);
  });

  app.openapi(putInvitationLinkRoute, async (c) => {
    const { tripId } = c.req.valid("param");
    const { role } = c.req.valid("json");
    const profileId = currentProfile(c).id;
    await allowCreate(profileId);
    return c.json(
      invitationOf(await upsertLinkInvitation(useCaseDeps, profileId, tripId, role)),
      200,
    );
  });

  app.openapi(regenerateInvitationLinkRoute, async (c) => {
    const { tripId } = c.req.valid("param");
    const profileId = currentProfile(c).id;
    await allowCreate(profileId);
    return c.json(
      invitationOf(await regenerateLinkInvitation(useCaseDeps, profileId, tripId)),
      200,
    );
  });

  app.openapi(createPersonalInvitationRoute, async (c) => {
    const { tripId } = c.req.valid("param");
    const input = c.req.valid("json");
    const profileId = currentProfile(c).id;
    await allowCreate(profileId);
    const invitation = await createPersonalInvitation(useCaseDeps, profileId, tripId, input);
    return c.json(invitationOf(invitation), 201);
  });

  app.openapi(cancelInvitationRoute, async (c) => {
    const { tripId, invitationId } = c.req.valid("param");
    await cancelInvitation(useCaseDeps, currentProfile(c).id, tripId, invitationId);
    return c.body(null, 204);
  });

  // Pública: sin sesión, con límite por IP.
  app.openapi(previewInvitationRoute, async (c) => {
    await allow(`invitaciones:ver:ip:${clientIp(c)}`, GRUPO_RATE_POLICIES.invitationPreviewPerIp);
    const { token } = c.req.valid("param");
    return c.json(await previewInvitation(useCaseDeps, token), 200);
  });

  app.openapi(acceptInvitationRoute, async (c) => {
    const profileId = currentProfile(c).id;
    await allow(
      `invitaciones:aceptar:${profileId}`,
      GRUPO_RATE_POLICIES.invitationAcceptPerProfile,
    );
    const { token } = c.req.valid("param");
    return c.json(await acceptInvitation(useCaseDeps, profileId, token), 200);
  });

  // Pública como la vista previa (quien rechaza puede no tener cuenta), con el mismo límite.
  app.openapi(declineInvitationRoute, async (c) => {
    await allow(
      `invitaciones:rechazar:ip:${clientIp(c)}`,
      GRUPO_RATE_POLICIES.invitationPreviewPerIp,
    );
    const { token } = c.req.valid("param");
    await declineInvitation(useCaseDeps, token);
    return c.body(null, 204);
  });
}
