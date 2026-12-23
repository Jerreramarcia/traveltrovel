import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import type { ApiResult } from "../../lib/apiResult";
import { useSession } from "../identidad";
import { downloadWithSession, fileCache, type OfflineTripPrefetch } from "../sinconexion";
import { ApiFailure } from "../viajes";
import {
  type Booking,
  type BookingFields,
  type BookingInput,
  type BookingList,
  bookingFileKey,
  bookingFileUri,
  createBooking,
  deleteBooking,
  deleteBookingFile,
  getBooking,
  listBookings,
  type LocalFile,
  updateBooking,
  uploadBookingFile,
} from "./api";

/** Clave de la caché de las reservas de un viaje (la lista y cada reserva cuelgan de ella). */
export const bookingsKey = (tripId: string) => ["cartera", tripId] as const;
export const bookingKey = (tripId: string, bookingId: string) =>
  ["cartera", tripId, "reserva", bookingId] as const;

function unwrap<T>(result: ApiResult<T>): T {
  if (!result.ok) throw new ApiFailure(result);
  return result.data;
}

const bookingsQueryFn = (tripId: string) => async (): Promise<Booking[]> =>
  unwrap<BookingList>(await listBookings(tripId)).bookings;

/** Reservas que la persona ve en el viaje: las del grupo y las suyas privadas. */
export function useBookings(tripId: string) {
  const { status } = useSession();
  return useQuery({
    queryKey: bookingsKey(tripId),
    enabled: status === "signedIn",
    queryFn: bookingsQueryFn(tripId),
  });
}

/**
 * Sin conexión: las reservas que ves y sus ficheros, guardados en el móvil de la cuenta. Los
 * ficheros se bajan con cualquier conexión (son lo que hace falta en el aeropuerto).
 */
export const prefetchWalletForOffline: OfflineTripPrefetch = async (
  queryClient,
  tripId,
  { profileId },
) => {
  const bookings = await queryClient.query({
    queryKey: bookingsKey(tripId),
    queryFn: bookingsQueryFn(tripId),
    staleTime: 0,
  });
  for (const booking of bookings) {
    for (const file of booking.files) {
      await fileCache.get(
        profileId,
        bookingFileKey(tripId, booking.id, file),
        downloadWithSession(profileId, bookingFileUri(tripId, booking.id, file.id)),
      );
    }
  }
};

/** Una reserva. Mientras llega, la de la lista si ya estaba cargada. */
export function useBooking(tripId: string, bookingId: string) {
  const { status } = useSession();
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: bookingKey(tripId, bookingId),
    enabled: status === "signedIn",
    queryFn: async (): Promise<Booking> => unwrap(await getBooking(tripId, bookingId)),
    initialData: () =>
      queryClient
        .getQueryData<Booking[]>(bookingsKey(tripId))
        ?.find((booking) => booking.id === bookingId),
  });
}

export type SaveBookingArgs = {
  /** Id de la reserva: el de la que se edita o el nuevo, generado una vez en el móvil. */
  bookingId: string;
  fields: BookingFields;
  existing: boolean;
  /** Ficheros nuevos, cada uno con su id del cliente. */
  upload: { id: string; file: LocalFile }[];
  /** Ficheros ya subidos que se quitan. */
  remove: string[];
};

export type SaveBookingResult =
  | { ok: true; booking: Booking }
  | { ok: false; step: "booking" | "files"; status: number; code?: string };

/**
 * Guarda la reserva y luego sus ficheros, uno a uno. Todo lleva id del cliente, así que si algo
 * falla se puede repetir el guardado entero sin duplicar nada. Al terminar invalida la Cartera.
 */
export function useSaveBooking(tripId: string) {
  const queryClient = useQueryClient();
  return useCallback(
    async ({ bookingId, fields, existing, upload, remove }: SaveBookingArgs) => {
      const saved = await (existing
        ? updateBooking(tripId, bookingId, fields)
        : createBooking(tripId, { id: bookingId, ...fields } satisfies BookingInput));
      if (!saved.ok) {
        return { ok: false, step: "booking", status: saved.status, code: saved.code } as const;
      }
      let booking = saved.data;
      let failure: SaveBookingResult | null = null;
      for (const fileId of remove) {
        const removed = await deleteBookingFile(tripId, booking.id, fileId);
        // Ya no estaba: da igual.
        if (!removed.ok && removed.status !== 404) {
          failure = { ok: false, step: "files", status: removed.status, code: removed.code };
          break;
        }
      }
      if (failure === null) {
        for (const { id, file } of upload) {
          const uploaded = await uploadBookingFile(tripId, booking.id, id, file);
          if (!uploaded.ok) {
            failure = { ok: false, step: "files", status: uploaded.status, code: uploaded.code };
            break;
          }
          booking = uploaded.data;
        }
      }
      await queryClient.invalidateQueries({ queryKey: bookingsKey(tripId) });
      return failure ?? ({ ok: true, booking } as const);
    },
    [queryClient, tripId],
  );
}

/**
 * Elimina la reserva e invalida la lista. La consulta de la propia reserva no se recarga (daría
 * 404); se quita de la caché.
 */
export function useDeleteBooking(tripId: string, bookingId: string) {
  const queryClient = useQueryClient();
  return useCallback(async () => {
    const result = await deleteBooking(tripId, bookingId);
    if (result.ok) {
      queryClient.removeQueries({ queryKey: bookingKey(tripId, bookingId) });
      await queryClient.invalidateQueries({
        queryKey: bookingsKey(tripId),
        predicate: (query) => query.queryKey[3] !== bookingId,
      });
    }
    return result;
  }, [queryClient, tripId, bookingId]);
}
