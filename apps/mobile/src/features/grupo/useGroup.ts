import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import type { ApiResult } from "../../lib/apiResult";
import { useSession } from "../identidad";
import type { OfflineTripPrefetch } from "../sinconexion";
import { ApiFailure, tripQueryKey, tripsQueryKey, type TripSummary } from "../viajes";
import {
  acceptInvitation,
  addGuest,
  cancelInvitation,
  changeRole,
  createPersonalInvitation,
  declineInvitation,
  getInvitationPreview,
  type GuestCreate,
  type InvitableRole,
  type Invitation,
  type InvitationList,
  type InvitationPreview,
  leaveTrip,
  listClaimableGuests,
  type LeaveTrip,
  listInvitations,
  listTravelers,
  type PersonalInvitationCreate,
  putInvitationLink,
  regenerateInvitationLink,
  removeGuest,
  type Travelers,
  undoClaim,
} from "./api";

/** Claves de la caché del grupo de un viaje. */
export const travelersQueryKey = (tripId: string) => ["grupo", tripId, "viajeros"] as const;
export const invitationsQueryKey = (tripId: string) => ["grupo", tripId, "invitaciones"] as const;
/** Vista previa pública de una invitación recibida (no depende de la sesión). */
export const invitationPreviewQueryKey = (token: string) => ["grupo", "invitacion", token] as const;

function unwrap<T>(result: ApiResult<T>): T {
  if (!result.ok) throw new ApiFailure(result);
  return result.data;
}

/** Miembros (con su rol, tú incluido) e invitaciones personales pendientes. */
export function useTravelers(tripId: string, { enabled = true }: { enabled?: boolean } = {}) {
  const { status } = useSession();
  return useQuery({
    queryKey: travelersQueryKey(tripId),
    enabled: enabled && status === "signedIn",
    queryFn: async (): Promise<Travelers> => unwrap(await listTravelers(tripId)),
  });
}

/** Sin conexión: los viajeros del viaje. */
export const prefetchTravelersForOffline: OfflineTripPrefetch = async (queryClient, tripId) =>
  await queryClient.query({
    queryKey: travelersQueryKey(tripId),
    queryFn: async (): Promise<Travelers> => unwrap(await listTravelers(tripId)),
    staleTime: 0,
  });

/** Enlace general y personales pendientes con su URL. Solo el organizador (`enabled`). */
export function useInvitations(tripId: string, { enabled = true }: { enabled?: boolean } = {}) {
  const { status } = useSession();
  return useQuery({
    queryKey: invitationsQueryKey(tripId),
    enabled: enabled && status === "signedIn",
    queryFn: async (): Promise<InvitationList> => unwrap(await listInvitations(tripId)),
  });
}

type GroupKey = "viajeros" | "invitaciones";
// Fijas a nivel de módulo: así no cambian entre renders.
const TRAVELERS: readonly GroupKey[] = ["viajeros"];
// El enlace devuelto ya es el bueno: se deja en la caché y no hace falta recargar nada.
const NONE: readonly GroupKey[] = [];
const BOTH: readonly GroupKey[] = ["viajeros", "invitaciones"];

/**
 * Ejecuta una llamada y, si va bien, invalida las claves del grupo indicadas. Ninguna toca los
 * datos del viaje en sí (`tripQueryKey`), salvo la que lo hace por su cuenta (`useUndoClaim`).
 */
function useGroupMutation<Args extends unknown[], T>(
  tripId: string,
  call: (...args: Args) => Promise<ApiResult<T>>,
  keys: readonly GroupKey[],
  onSuccess?: (data: T) => void,
) {
  const queryClient = useQueryClient();
  return useCallback(
    async (...args: Args) => {
      const result = await call(...args);
      if (result.ok) {
        onSuccess?.(result.data);
        await Promise.all(
          keys.map((key) => queryClient.invalidateQueries({ queryKey: ["grupo", tripId, key] })),
        );
      }
      return result;
    },
    [queryClient, tripId, call, keys, onSuccess],
  );
}

/** Deja el enlace devuelto en la caché sin esperar a la recarga. */
function useStoreLink(tripId: string) {
  const queryClient = useQueryClient();
  return useCallback(
    (link: Invitation) => {
      queryClient.setQueryData<InvitationList>(invitationsQueryKey(tripId), (list) =>
        list === undefined ? list : { ...list, link },
      );
    },
    [queryClient, tripId],
  );
}

/** `PUT …/enlace`: crea el enlace general o le cambia el rol. */
export function useUpsertLink(tripId: string) {
  const call = useCallback(
    async (role: InvitableRole) => await putInvitationLink(tripId, role),
    [tripId],
  );
  return useGroupMutation(tripId, call, NONE, useStoreLink(tripId));
}

/** Token nuevo para el enlace general: el anterior deja de valer. */
export function useRegenerateLink(tripId: string) {
  const call = useCallback(async () => await regenerateInvitationLink(tripId), [tripId]);
  return useGroupMutation(tripId, call, NONE, useStoreLink(tripId));
}

/** Invitación personal de un solo uso; queda pendiente en las dos listas. */
export function useCreatePersonalInvitation(tripId: string) {
  const call = useCallback(
    async (body: PersonalInvitationCreate) => await createPersonalInvitation(tripId, body),
    [tripId],
  );
  return useGroupMutation(tripId, call, BOTH);
}

export function useCancelInvitation(tripId: string) {
  const call = useCallback(
    async (invitationId: string) => await cancelInvitation(tripId, invitationId),
    [tripId],
  );
  return useGroupMutation(tripId, call, BOTH);
}

export function useAddGuest(tripId: string) {
  const call = useCallback(async (body: GuestCreate) => await addGuest(tripId, body), [tripId]);
  return useGroupMutation(tripId, call, TRAVELERS);
}

export function useRemoveGuest(tripId: string) {
  const call = useCallback(
    async (participantId: string) => await removeGuest(tripId, participantId),
    [tripId],
  );
  return useGroupMutation(tripId, call, TRAVELERS);
}

/** El organizador devuelve a una persona su ficha sin cuenta: se recargan los viajeros. */
export function useUndoClaim(tripId: string) {
  const queryClient = useQueryClient();
  const call = useCallback(
    async (participantId: string) => await undoClaim(tripId, participantId),
    [tripId],
  );
  const run = useGroupMutation(tripId, call, TRAVELERS);
  return useCallback(
    async (participantId: string) => {
      const result = await run(participantId);
      if (result.ok) {
        // La ficha recupera sus gastos (saldos, resumen, nombres) y cambia el número de miembros.
        // Clave literal: `grupo` no importa de `gastos` (frontera entre features).
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["gastos", tripId] }),
          queryClient.invalidateQueries({ queryKey: tripQueryKey(tripId), exact: true }),
        ]);
      }
      return result;
    },
    [queryClient, run, tripId],
  );
}

/** El organizador cambia el rol de un miembro con cuenta: Viajero, Solo gastos o Solo ver. */
export function useChangeRole(tripId: string) {
  const call = useCallback(
    async (participantId: string, role: InvitableRole) =>
      await changeRole(tripId, participantId, role),
    [tripId],
  );
  return useGroupMutation(tripId, call, TRAVELERS);
}

/** Vista previa de la invitación `token`. Funciona con y sin sesión. */
export function useInvitationPreview(
  token: string,
  { enabled = true }: { enabled?: boolean } = {},
) {
  return useQuery({
    queryKey: invitationPreviewQueryKey(token),
    enabled,
    queryFn: async (): Promise<InvitationPreview> => unwrap(await getInvitationPreview(token)),
  });
}

/** Fichas sin cuenta que puedes ocupar al unirte (pide sesión). Sin caché: cada vez, al día. */
export function useClaimableGuests() {
  return listClaimableGuests;
}

/**
 * Acepta la invitación (con `claimGuestId`, ocupando esa ficha); si va bien, la lista de viajes se recarga con el viaje nuevo y se olvida la
 * vista previa (al reabrir el enlace no sale como vigente). Se quita, no se invalida: invalidarla
 * la pediría otra vez con la pantalla aún abierta.
 */
export function useAcceptInvitation() {
  const queryClient = useQueryClient();
  return useCallback(
    async (token: string, claimGuestId?: string) => {
      const result = await acceptInvitation(token, claimGuestId);
      if (result.ok) {
        queryClient.removeQueries({ queryKey: invitationPreviewQueryKey(token) });
        await queryClient.invalidateQueries({ queryKey: tripsQueryKey });
      }
      return result;
    },
    [queryClient],
  );
}

/** Rechaza la invitación (pública) y, si va bien, olvida su vista previa. */
export function useDeclineInvitation() {
  const queryClient = useQueryClient();
  return useCallback(
    async (token: string) => {
      const result = await declineInvitation(token);
      if (result.ok) queryClient.removeQueries({ queryKey: invitationPreviewQueryKey(token) });
      return result;
    },
    [queryClient],
  );
}

/**
 * Sales del viaje. Si va bien, el viaje desaparece de la caché (de la lista, su ficha y su grupo) y
 * la lista de viajes se recarga. Solo la lista (`exact`): invalidar por prefijo pediría otra vez el
 * viaje que acabas de dejar. Si la API lo rechaza (409 o 403), tu rol o los miembros han cambiado:
 * se recargan el viaje y sus viajeros para pintar lo que toca.
 */
export function useLeaveTrip(tripId: string) {
  const queryClient = useQueryClient();
  return useCallback(
    async (body: LeaveTrip) => {
      const result = await leaveTrip(tripId, body);
      if (result.ok) {
        queryClient.setQueryData<TripSummary[]>(tripsQueryKey, (list) =>
          list?.filter((trip) => trip.id !== tripId),
        );
        queryClient.removeQueries({ queryKey: tripQueryKey(tripId), exact: true });
        queryClient.removeQueries({ queryKey: ["grupo", tripId] });
        // Sin esperar: la despedida no aguarda a que llegue la lista.
        void queryClient.invalidateQueries({ queryKey: tripsQueryKey, exact: true });
      } else if (result.status === 409 || result.status === 403) {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: tripQueryKey(tripId), exact: true }),
          queryClient.invalidateQueries({ queryKey: travelersQueryKey(tripId) }),
        ]);
      }
      return result;
    },
    [queryClient, tripId],
  );
}
