import type { paths } from "@app/contracts/client";
import { getApiClient } from "../../lib/api";
import { guarded } from "../../lib/apiResult";

// Llamadas del grupo de un viaje: viajeros, invitaciones y personas sin cuenta. Ninguna lanza:
// devuelven `ApiResult`. Nunca se registra lo que viaja (nombres, contactos, enlaces).

type Json<T> = T extends { content: { "application/json": infer B } } ? B : never;

export type Travelers = Json<paths["/v1/viajes/{tripId}/viajeros"]["get"]["responses"][200]>;
export type Traveler = Travelers["members"][number];
export type PendingInvitation = Travelers["pending"][number];
export type InvitationList = Json<
  paths["/v1/viajes/{tripId}/invitaciones"]["get"]["responses"][200]
>;
export type Invitation = InvitationList["pending"][number];
export type InvitableRole = Invitation["role"];
export type PersonalInvitationCreate = NonNullable<
  paths["/v1/viajes/{tripId}/invitaciones"]["post"]["requestBody"]
>["content"]["application/json"];
export type GuestCreate = NonNullable<
  paths["/v1/viajes/{tripId}/viajeros/sin-cuenta"]["post"]["requestBody"]
>["content"]["application/json"];

const tripParams = (tripId: string) => ({ params: { path: { tripId } } });

export const listTravelers = async (tripId: string) =>
  await guarded(
    async () => await getApiClient().GET("/v1/viajes/{tripId}/viajeros", tripParams(tripId)),
  );

/** Solo el organizador: a los demás la API responde 403. */
export const listInvitations = async (tripId: string) =>
  await guarded(
    async () => await getApiClient().GET("/v1/viajes/{tripId}/invitaciones", tripParams(tripId)),
  );

/** Crea el enlace general o le cambia el rol (mismo token). */
export const putInvitationLink = async (tripId: string, role: InvitableRole) =>
  await guarded(
    async () =>
      await getApiClient().PUT("/v1/viajes/{tripId}/invitaciones/enlace", {
        ...tripParams(tripId),
        body: { role },
      }),
  );

/** Enlace general con token nuevo: el anterior deja de valer. */
export const regenerateInvitationLink = async (tripId: string) =>
  await guarded(
    async () =>
      await getApiClient().POST(
        "/v1/viajes/{tripId}/invitaciones/enlace/regenerar",
        tripParams(tripId),
      ),
  );

export const createPersonalInvitation = async (tripId: string, body: PersonalInvitationCreate) =>
  await guarded(
    async () =>
      await getApiClient().POST("/v1/viajes/{tripId}/invitaciones", {
        ...tripParams(tripId),
        body,
      }),
  );

export const cancelInvitation = async (tripId: string, invitationId: string) =>
  await guarded<undefined>(
    async () =>
      await getApiClient().DELETE("/v1/viajes/{tripId}/invitaciones/{invitationId}", {
        params: { path: { tripId, invitationId } },
      }),
  );

export const addGuest = async (tripId: string, body: GuestCreate) =>
  await guarded(
    async () =>
      await getApiClient().POST("/v1/viajes/{tripId}/viajeros/sin-cuenta", {
        ...tripParams(tripId),
        body,
      }),
  );

/** Solo se quitan personas sin cuenta (expulsar a un miembro con cuenta no existe). */
export const removeGuest = async (tripId: string, participantId: string) =>
  await guarded<undefined>(
    async () =>
      await getApiClient().DELETE("/v1/viajes/{tripId}/viajeros/{participantId}", {
        params: { path: { tripId, participantId } },
      }),
  );

/**
 * Solo el organizador. La cuenta sigue en el viaje como persona nueva, sin gastos; la ficha sin
 * cuenta vuelve con los suyos.
 */
export const undoClaim = async (tripId: string, participantId: string) =>
  await guarded(
    async () =>
      await getApiClient().POST("/v1/viajes/{tripId}/viajeros/{participantId}/deshacer-union", {
        params: { path: { tripId, participantId } },
      }),
  );

export const changeRole = async (tripId: string, participantId: string, role: InvitableRole) =>
  await guarded(
    async () =>
      await getApiClient().PATCH("/v1/viajes/{tripId}/viajeros/{participantId}", {
        params: { path: { tripId, participantId } },
        body: { role },
      }),
  );

// Invitación recibida: la vista previa y rechazar son públicas; aceptar pide sesión.
export type InvitationPreview = Json<paths["/v1/invitaciones/{token}"]["get"]["responses"][200]>;

const tokenParams = (token: string) => ({ params: { path: { token } } });

/** 404 si el token no existe; 410 `INVITATION_EXPIRED` si caducó, se usó, se canceló o se rechazó. */
export const getInvitationPreview = async (token: string) =>
  await guarded(
    async () => await getApiClient().GET("/v1/invitaciones/{token}", tokenParams(token)),
  );

export type ClaimableGuests = Json<
  paths["/v1/invitaciones/{token}/sin-cuenta"]["get"]["responses"][200]
>;

/** Pide sesión. 410 `INVITATION_EXPIRED` si la invitación ya no vale. */
export const listClaimableGuests = async (token: string) =>
  await guarded(
    async () => await getApiClient().GET("/v1/invitaciones/{token}/sin-cuenta", tokenParams(token)),
  );

/**
 * Sin `claimGuestId` te unes como persona nueva (sin cuerpo); con él, ocupas esa ficha sin
 * cuenta y heredas sus gastos. 409 `GUEST_ALREADY_CLAIMED` si otra persona la ocupó antes.
 */
export const acceptInvitation = async (token: string, claimGuestId?: string) =>
  await guarded(
    async () =>
      await getApiClient().POST("/v1/invitaciones/{token}/aceptar", {
        ...tokenParams(token),
        ...(claimGuestId === undefined ? {} : { body: { claimGuestId } }),
      }),
  );

export const declineInvitation = async (token: string) =>
  await guarded<undefined>(
    async () => await getApiClient().POST("/v1/invitaciones/{token}/rechazar", tokenParams(token)),
  );

export type LeaveTrip = NonNullable<
  paths["/v1/viajes/{tripId}/salir"]["post"]["requestBody"]
>["content"]["application/json"];

/**
 * Sales del viaje. El organizador nombra a su sucesor (un miembro con cuenta); los demás mandan el
 * cuerpo vacío. 409 `ORGANIZER_MUST_TRANSFER` si el organizador no lo nombra y hay a quién;
 * 409 `LAST_ACCOUNT_MEMBER` si es el único con cuenta (tiene que eliminarlo).
 */
export const leaveTrip = async (tripId: string, body: LeaveTrip) =>
  await guarded<undefined>(
    async () =>
      await getApiClient().POST("/v1/viajes/{tripId}/salir", { ...tripParams(tripId), body }),
  );
