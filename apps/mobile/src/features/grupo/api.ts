import type { paths } from "@app/contracts/client";
import { getApiClient } from "../../lib/api";
import { type ApiResult, guarded } from "../../lib/apiResult";

// Llamadas del grupo de un viaje: viajeros, invitaciones y personas sin cuenta. Ninguna lanza:
// devuelven `ApiResult`. Nunca se registra lo que viaja (nombres, contactos, enlaces).

type Json<T> = T extends { content: { "application/json": infer B } } ? B : never;

export type Travelers = Json<paths["/v1/viajes/{tripId}/viajeros"]["get"]["responses"][200]>;
export type Traveler = Travelers["members"][number];
export type PendingInvitation = Travelers["pending"][number];
// El esquema `Invitation` del contrato sale nulable (se registra con el `.nullable()` de `link`).
// La API nunca devuelve null salvo en `link`: aquí se quita (ver `withoutNull`).
export type Invitation = NonNullable<
  Json<paths["/v1/viajes/{tripId}/invitaciones/enlace"]["put"]["responses"][200]>
>;
export type InvitationList = { link: Invitation | null; pending: Invitation[] };
export type InvitableRole = Invitation["role"];
export type PersonalInvitationCreate = NonNullable<
  paths["/v1/viajes/{tripId}/invitaciones"]["post"]["requestBody"]
>["content"]["application/json"];
export type GuestCreate = NonNullable<
  paths["/v1/viajes/{tripId}/viajeros/sin-cuenta"]["post"]["requestBody"]
>["content"]["application/json"];

/** Quita el null que el contrato añade de más a `Invitation` (ver arriba). */
const withoutNull = <T>(result: ApiResult<unknown>) => result as ApiResult<T>;

const tripParams = (tripId: string) => ({ params: { path: { tripId } } });

export const listTravelers = async (tripId: string) =>
  await guarded(
    async () => await getApiClient().GET("/v1/viajes/{tripId}/viajeros", tripParams(tripId)),
  );

/** Solo el organizador: a los demás la API responde 403. */
export const listInvitations = async (tripId: string) =>
  withoutNull<InvitationList>(
    await guarded(
      async () => await getApiClient().GET("/v1/viajes/{tripId}/invitaciones", tripParams(tripId)),
    ),
  );

/** Crea el enlace general o le cambia el rol (mismo token). */
export const putInvitationLink = async (tripId: string, role: InvitableRole) =>
  withoutNull<Invitation>(
    await guarded(
      async () =>
        await getApiClient().PUT("/v1/viajes/{tripId}/invitaciones/enlace", {
          ...tripParams(tripId),
          body: { role },
        }),
    ),
  );

/** Enlace general con token nuevo: el anterior deja de valer. */
export const regenerateInvitationLink = async (tripId: string) =>
  withoutNull<Invitation>(
    await guarded(
      async () =>
        await getApiClient().POST(
          "/v1/viajes/{tripId}/invitaciones/enlace/regenerar",
          tripParams(tripId),
        ),
    ),
  );

export const createPersonalInvitation = async (tripId: string, body: PersonalInvitationCreate) =>
  withoutNull<Invitation>(
    await guarded(
      async () =>
        await getApiClient().POST("/v1/viajes/{tripId}/invitaciones", {
          ...tripParams(tripId),
          body,
        }),
    ),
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

export const changeRole = async (tripId: string, participantId: string, role: InvitableRole) =>
  await guarded(
    async () =>
      await getApiClient().PATCH("/v1/viajes/{tripId}/viajeros/{participantId}", {
        params: { path: { tripId, participantId } },
        body: { role },
      }),
  );
