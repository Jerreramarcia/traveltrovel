import {
  acceptInvitationRoute,
  type AcceptInvitationBody,
  addUncountedTravelerRoute,
  cancelInvitationRoute,
  changeTravelerRoleRoute,
  createPersonalInvitationRoute,
  declineInvitationRoute,
  leaveTripRoute,
  listClaimableGuestsRoute,
  listInvitationsRoute,
  listTravelersRoute,
  previewInvitationRoute,
  putInvitationLinkRoute,
  regenerateInvitationLinkRoute,
  removeTravelerRoute,
  undoClaimRoute,
  type Invitation as InvitationResponse,
  type Traveler,
} from "@app/contracts";
import { DomainError } from "@app/shared";
import type { OpenAPIHono } from "@hono/zod-openapi";
import type { Context, MiddlewareHandler } from "hono";
import { requireAuth, verify, type AuthVariables } from "../../../platform/auth-middleware.js";
import type { DataExportRegistry } from "../../../platform/data-export.js";
import type { EventBus } from "../../../platform/events.js";
import type { Logger } from "../../../platform/observability.js";
import type { RateLimiter } from "../../../platform/rate-limit.js";
import type { AccountDeleted, AuthProvider } from "../../identidad/index.js";
import {
  currentProfile,
  requireProfile,
  type EnsureProfileDeps,
  type Profile,
} from "../../perfil/index.js";
import type { TripDeleted, TripMembership, TripRepository } from "../../viajes/index.js";
import type { Invitation } from "../domain/invitation.js";
import { AccountDeletionFailed, handleAccountDeleted } from "../application/account-deleted.js";
import { registerGroupExport } from "../application/export.js";
import type { GroupRepository } from "../application/group-repository.js";
import {
  acceptInvitation,
  cancelInvitation,
  createPersonalInvitation,
  declineInvitation,
  listClaimableGuests,
  listInvitations,
  previewInvitation,
  regenerateLinkInvitation,
  upsertLinkInvitation,
  type InvitationDeps,
} from "../application/invitation-use-cases.js";
import {
  addGuest,
  changeRole,
  leaveTrip,
  listTravelers,
  removeGuest,
  undoGuestClaim,
  type TravelerView,
} from "../application/member-use-cases.js";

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
  /** Aquí registra `grupo` su sección de la descarga de datos. */
  dataExport: DataExportRegistry;
  /** Para los fallos de los suscriptores, que nunca se propagan. */
  logger: Pick<Logger, "error">;
  /** Borra un viaje y sus paradas (`TripRepository.delete`): al borrar la cuenta de quien lo tenía solo. */
  deleteTrip(tripId: string): Promise<void>;
  /** Los viajes que creó una persona (`TripRepository.listIdsByOwner`), para el borrado de cuenta. */
  ownedTripIds(profileId: string): Promise<string[]>;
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

  registerGroupExport(deps.dataExport, { repo: deps.repo });

  /**
   * Los suscriptores nunca lanzan: el bus es síncrono y un error convertiría en un 500 una
   * escritura ya confirmada. Se registra sin datos personales.
   */
  const logFailure = (msg: string, error: unknown) => {
    deps.logger.error(msg, {
      name: error instanceof Error ? error.name : typeof error,
      // Un nombre de error por viaje que falló al borrar la cuenta; nada de la persona.
      ...(error instanceof AccountDeletionFailed ? { failures: error.failures } : {}),
    });
  };
  deps.events.subscribe<AccountDeleted>("identidad.AccountDeleted", async (event) => {
    try {
      await handleAccountDeleted(deps, event.profileId);
    } catch (error) {
      logFailure("grupo: AccountDeleted handler failed", error);
    }
  });
  // Eliminar un viaje borra sus participantes e invitaciones (spec §6.2).
  deps.events.subscribe<TripDeleted>("viajes.TripDeleted", async (event) => {
    try {
      await deps.repo.deleteTripData(event.tripId);
    } catch (error) {
      logFailure("grupo: TripDeleted handler failed", error);
    }
  });

  const travelerOf = (t: TravelerView): Traveler => ({
    participantId: t.participantId,
    name: t.name,
    role: t.role,
    isMe: t.isMe,
    contact: t.contact,
    claimedFromName: t.claimedFromName,
  });

  const invitationOf = (i: Invitation): InvitationResponse => ({
    id: i.id,
    kind: i.kind,
    role: i.role,
    inviteeName: i.inviteeName,
    url: `${deps.inviteBaseUrl}/i/${i.token}`,
    expiresAt: i.expiresAt.toISOString(),
  });

  const auth = requireAuth(verify(deps.auth));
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
  app.use("/v1/invitaciones/:token/sin-cuenta", signedIn);
  app.use("/v1/viajes/:tripId/viajeros", signedIn);
  app.use("/v1/viajes/:tripId/viajeros/*", signedIn);
  app.use("/v1/viajes/:tripId/salir", signedIn);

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

  app.openapi(listTravelersRoute, async (c) => {
    const { tripId } = c.req.valid("param");
    const { members, pending } = await listTravelers(useCaseDeps, currentProfile(c).id, tripId);
    return c.json(
      {
        members: members.map(travelerOf),
        pending: pending.map((p) => ({ ...p, expiresAt: p.expiresAt.toISOString() })),
      },
      200,
    );
  });

  app.openapi(addUncountedTravelerRoute, async (c) => {
    const { tripId } = c.req.valid("param");
    const added = await addGuest(useCaseDeps, currentProfile(c).id, tripId, c.req.valid("json"));
    return c.json(travelerOf(added), 201);
  });

  app.openapi(changeTravelerRoleRoute, async (c) => {
    const { tripId, participantId } = c.req.valid("param");
    const { role } = c.req.valid("json");
    const changed = await changeRole(
      useCaseDeps,
      currentProfile(c).id,
      tripId,
      participantId,
      role,
    );
    return c.json(travelerOf(changed), 200);
  });

  app.openapi(undoClaimRoute, async (c) => {
    const { tripId, participantId } = c.req.valid("param");
    const undone = await undoGuestClaim(useCaseDeps, currentProfile(c).id, tripId, participantId);
    return c.json(travelerOf(undone), 200);
  });

  app.openapi(removeTravelerRoute, async (c) => {
    const { tripId, participantId } = c.req.valid("param");
    await removeGuest(useCaseDeps, currentProfile(c).id, tripId, participantId);
    return c.body(null, 204);
  });

  app.openapi(leaveTripRoute, async (c) => {
    const { tripId } = c.req.valid("param");
    const { newOrganizerParticipantId } = c.req.valid("json");
    await leaveTrip(useCaseDeps, currentProfile(c).id, tripId, newOrganizerParticipantId);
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
    // El cuerpo es opcional: sin él (clientes antiguos) no hay Content-Type y no se valida nada.
    const body = c.req.header("content-type")?.includes("json")
      ? (c.req.valid("json" as never) as AcceptInvitationBody | undefined)
      : undefined;
    const opts = body?.claimGuestId === undefined ? {} : { claimGuestId: body.claimGuestId };
    return c.json(await acceptInvitation(useCaseDeps, profileId, token, opts), 200);
  });

  app.openapi(listClaimableGuestsRoute, async (c) => {
    const profileId = currentProfile(c).id;
    await allow(`invitaciones:sin-cuenta:${profileId}`, GRUPO_RATE_POLICIES.invitationPreviewPerIp);
    const { token } = c.req.valid("param");
    return c.json({ guests: await listClaimableGuests(useCaseDeps, profileId, token) }, 200);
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
