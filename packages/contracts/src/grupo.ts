import { createRoute, z } from "@hono/zod-openapi";
import { ErrorResponseSchema } from "./errors.js";

export const INVITATION_TTL_DAYS = 7;
// 16 bytes aleatorios en base64url: 22 caracteres.
export const INVITATION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{22}$/;

export const InvitableRoleSchema = z
  .enum(["traveler", "spender", "viewer"])
  .openapi("InvitableRole");
export type InvitableRole = z.infer<typeof InvitableRoleSchema>;

const PersonNameSchema = z.string().trim().min(1).max(60);

export const InvitationSchema = z
  .object({
    id: z.uuid(),
    kind: z.enum(["link", "personal"]),
    role: InvitableRoleSchema,
    inviteeName: z.string().nullable(),
    url: z.string().min(1),
    expiresAt: z.iso.datetime(),
  })
  .openapi("Invitation");
export type Invitation = z.infer<typeof InvitationSchema>;

export const InvitationListSchema = z
  // Unión y no `.nullable()`: así el componente `Invitation` no se registra nulable.
  .object({ link: z.union([InvitationSchema, z.null()]), pending: z.array(InvitationSchema) })
  .openapi("InvitationList");
export type InvitationList = z.infer<typeof InvitationListSchema>;

export const InvitationPreviewSchema = z
  .object({
    kind: z.enum(["link", "personal"]),
    role: InvitableRoleSchema,
    trip: z.object({ name: z.string(), startDate: z.iso.date(), endDate: z.iso.date() }),
    inviterFirstName: z.string(),
    memberCount: z.number().int().min(0),
  })
  .openapi("InvitationPreview");
export type InvitationPreview = z.infer<typeof InvitationPreviewSchema>;

export const TravelerSchema = z
  .object({
    participantId: z.uuid(),
    name: z.string(),
    role: z.enum(["organizer", "traveler", "spender", "viewer", "guest"]),
    isMe: z.boolean(),
    // Solo lo ve el organizador; para los demás es null.
    contact: z.string().nullable(),
    // Nombre de la ficha sin cuenta que esta persona ocupó al unirse. Solo lo ve el organizador;
    // para los demás es null.
    claimedFromName: z.string().nullable(),
  })
  .openapi("Traveler");
export type Traveler = z.infer<typeof TravelerSchema>;

export const TravelersSchema = z
  .object({
    members: z.array(TravelerSchema),
    pending: z.array(
      z.object({
        invitationId: z.uuid(),
        inviteeName: z.string().nullable(),
        role: InvitableRoleSchema,
        expiresAt: z.iso.datetime(),
      }),
    ),
  })
  .openapi("Travelers");
export type Travelers = z.infer<typeof TravelersSchema>;

export const InvitationLinkPutSchema = z
  .object({ role: InvitableRoleSchema })
  .openapi("InvitationLinkPut");
export type InvitationLinkPut = z.infer<typeof InvitationLinkPutSchema>;

export const InvitationPersonalCreateSchema = z
  .object({ inviteeName: PersonNameSchema, role: InvitableRoleSchema })
  .openapi("InvitationPersonalCreate");
export type InvitationPersonalCreate = z.infer<typeof InvitationPersonalCreateSchema>;

export const UncountedTravelerCreateSchema = z
  .object({ name: PersonNameSchema, contact: z.string().trim().max(120).optional() })
  .openapi("UncountedTravelerCreate");
export type UncountedTravelerCreate = z.infer<typeof UncountedTravelerCreateSchema>;

export const TravelerRolePatchSchema = z
  .object({ role: InvitableRoleSchema })
  .openapi("TravelerRolePatch");
export type TravelerRolePatch = z.infer<typeof TravelerRolePatchSchema>;

export const LeaveTripSchema = z
  .object({ newOrganizerParticipantId: z.uuid().optional() })
  .openapi("LeaveTrip");
export type LeaveTrip = z.infer<typeof LeaveTripSchema>;

export const AcceptedInvitationSchema = z
  .object({ tripId: z.uuid() })
  .openapi("AcceptedInvitation");
export type AcceptedInvitation = z.infer<typeof AcceptedInvitationSchema>;

export const AcceptInvitationBodySchema = z
  .object({ claimGuestId: z.uuid().optional() })
  .openapi("AcceptInvitationBody");
export type AcceptInvitationBody = z.infer<typeof AcceptInvitationBodySchema>;

export const ClaimableGuestsSchema = z
  .object({ guests: z.array(z.object({ id: z.uuid(), displayName: z.string() })) })
  .openapi("ClaimableGuests");
export type ClaimableGuests = z.infer<typeof ClaimableGuestsSchema>;

export const InvitationTokenParamsSchema = z.object({
  token: z.string().regex(INVITATION_TOKEN_PATTERN),
});
const TripParamsSchema = z.object({ tripId: z.uuid() });
const InvitationParamsSchema = z.object({ tripId: z.uuid(), invitationId: z.uuid() });
const ParticipantParamsSchema = z.object({ tripId: z.uuid(), participantId: z.uuid() });

const bearer = [{ bearerAuth: [] }];
const errorContent = { "application/json": { schema: ErrorResponseSchema } };
const unauthenticated = { content: errorContent, description: "Sin sesión válida" };
// También un token o un uuid mal formados en la ruta (`defaultHook` responde 400).
const invalid = { content: errorContent, description: "Petición inválida" };
const rateLimited = { content: errorContent, description: "RATE_LIMITED" };
const forbidden = { content: errorContent, description: "Miembro sin permiso" };
const notFound = { content: errorContent, description: "No existe o no eres miembro" };
const json = <T extends z.ZodType>(schema: T) => ({ "application/json": { schema } });
const body = <T extends z.ZodType>(schema: T) => ({ content: json(schema), required: true });

export const listTravelersRoute = createRoute({
  method: "get",
  path: "/v1/viajes/{tripId}/viajeros",
  security: bearer,
  request: { params: TripParamsSchema },
  responses: {
    200: { content: json(TravelersSchema), description: "Viajeros del viaje" },
    400: invalid,
    401: unauthenticated,
    404: notFound,
  },
});

export const listInvitationsRoute = createRoute({
  method: "get",
  path: "/v1/viajes/{tripId}/invitaciones",
  security: bearer,
  request: { params: TripParamsSchema },
  responses: {
    200: {
      content: json(InvitationListSchema),
      description: "Enlace general e invitaciones pendientes",
    },
    400: invalid,
    401: unauthenticated,
    403: forbidden,
    404: notFound,
  },
});

export const putInvitationLinkRoute = createRoute({
  method: "put",
  path: "/v1/viajes/{tripId}/invitaciones/enlace",
  security: bearer,
  request: { params: TripParamsSchema, body: body(InvitationLinkPutSchema) },
  responses: {
    200: {
      content: json(InvitationSchema),
      description: "Enlace creado, o con el rol cambiado y el mismo token",
    },
    400: invalid,
    401: unauthenticated,
    403: forbidden,
    404: notFound,
    429: rateLimited,
  },
});

export const regenerateInvitationLinkRoute = createRoute({
  method: "post",
  path: "/v1/viajes/{tripId}/invitaciones/enlace/regenerar",
  security: bearer,
  request: { params: TripParamsSchema },
  responses: {
    200: { content: json(InvitationSchema), description: "Enlace con token nuevo" },
    400: invalid,
    401: unauthenticated,
    403: forbidden,
    404: notFound,
    429: rateLimited,
  },
});

export const createPersonalInvitationRoute = createRoute({
  method: "post",
  path: "/v1/viajes/{tripId}/invitaciones",
  security: bearer,
  request: { params: TripParamsSchema, body: body(InvitationPersonalCreateSchema) },
  responses: {
    201: { content: json(InvitationSchema), description: "Invitación personal creada" },
    400: invalid,
    401: unauthenticated,
    403: forbidden,
    404: notFound,
    429: rateLimited,
  },
});

export const cancelInvitationRoute = createRoute({
  method: "delete",
  path: "/v1/viajes/{tripId}/invitaciones/{invitationId}",
  security: bearer,
  request: { params: InvitationParamsSchema },
  responses: {
    204: { description: "Invitación cancelada" },
    400: invalid,
    401: unauthenticated,
    403: forbidden,
    404: notFound,
  },
});

export const addUncountedTravelerRoute = createRoute({
  method: "post",
  path: "/v1/viajes/{tripId}/viajeros/sin-cuenta",
  security: bearer,
  request: { params: TripParamsSchema, body: body(UncountedTravelerCreateSchema) },
  responses: {
    201: { content: json(TravelerSchema), description: "Persona sin cuenta añadida" },
    400: invalid,
    401: unauthenticated,
    403: forbidden,
    404: notFound,
  },
});

export const changeTravelerRoleRoute = createRoute({
  method: "patch",
  path: "/v1/viajes/{tripId}/viajeros/{participantId}",
  security: bearer,
  request: { params: ParticipantParamsSchema, body: body(TravelerRolePatchSchema) },
  responses: {
    200: { content: json(TravelerSchema), description: "Rol cambiado" },
    400: invalid,
    401: unauthenticated,
    403: forbidden,
    404: notFound,
  },
});

export const removeTravelerRoute = createRoute({
  method: "delete",
  path: "/v1/viajes/{tripId}/viajeros/{participantId}",
  security: bearer,
  request: { params: ParticipantParamsSchema },
  responses: {
    204: { description: "Persona sin cuenta quitada" },
    400: invalid,
    401: unauthenticated,
    403: forbidden,
    404: notFound,
  },
});

export const leaveTripRoute = createRoute({
  method: "post",
  path: "/v1/viajes/{tripId}/salir",
  security: bearer,
  request: { params: TripParamsSchema, body: body(LeaveTripSchema) },
  responses: {
    204: { description: "Has salido del viaje" },
    400: invalid,
    401: unauthenticated,
    // El sucesor elegido no puede organizar: no tiene cuenta, ya salió o eres tú.
    403: forbidden,
    404: notFound,
    409: {
      content: errorContent,
      description: "ORGANIZER_MUST_TRANSFER o LAST_ACCOUNT_MEMBER",
    },
  },
});

export const previewInvitationRoute = createRoute({
  method: "get",
  path: "/v1/invitaciones/{token}",
  request: { params: InvitationTokenParamsSchema },
  responses: {
    200: { content: json(InvitationPreviewSchema), description: "Vista previa pública" },
    400: invalid,
    404: { content: errorContent, description: "Token inventado" },
    410: { content: errorContent, description: "INVITATION_EXPIRED" },
    429: rateLimited,
  },
});

export const acceptInvitationRoute = createRoute({
  method: "post",
  path: "/v1/invitaciones/{token}/aceptar",
  security: bearer,
  // El cuerpo es opcional: sin él te unes como persona nueva.
  request: {
    params: InvitationTokenParamsSchema,
    body: { content: json(AcceptInvitationBodySchema), required: false },
  },
  responses: {
    200: { content: json(AcceptedInvitationSchema), description: "Te has unido al viaje" },
    400: invalid,
    401: unauthenticated,
    404: { content: errorContent, description: "Token inventado" },
    409: { content: errorContent, description: "GUEST_ALREADY_CLAIMED" },
    410: { content: errorContent, description: "INVITATION_EXPIRED" },
    429: rateLimited,
  },
});

export const declineInvitationRoute = createRoute({
  method: "post",
  path: "/v1/invitaciones/{token}/rechazar",
  request: { params: InvitationTokenParamsSchema },
  responses: {
    204: { description: "Invitación rechazada" },
    400: invalid,
    404: { content: errorContent, description: "Token inventado" },
    410: { content: errorContent, description: "INVITATION_EXPIRED" },
    429: rateLimited,
  },
});

export const listClaimableGuestsRoute = createRoute({
  method: "get",
  path: "/v1/invitaciones/{token}/sin-cuenta",
  security: bearer,
  request: { params: InvitationTokenParamsSchema },
  responses: {
    200: {
      content: json(ClaimableGuestsSchema),
      description: "Fichas sin cuenta que se pueden ocupar",
    },
    400: invalid,
    401: unauthenticated,
    404: { content: errorContent, description: "Token inventado" },
    410: { content: errorContent, description: "INVITATION_EXPIRED" },
    429: rateLimited,
  },
});

export const undoClaimRoute = createRoute({
  method: "post",
  path: "/v1/viajes/{tripId}/viajeros/{participantId}/deshacer-union",
  security: bearer,
  request: { params: ParticipantParamsSchema },
  responses: {
    200: { content: json(TravelerSchema), description: "Ficha sin cuenta restaurada" },
    400: invalid,
    401: unauthenticated,
    403: forbidden,
    404: notFound,
  },
});
