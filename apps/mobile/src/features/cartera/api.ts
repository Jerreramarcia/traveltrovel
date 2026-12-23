import type {
  BOOKING_CODE_FORMATS,
  BOOKING_FILE_TYPES,
  BOOKING_KINDS,
  BOOKING_VISIBILITIES,
} from "@app/contracts/schemas";
import type { Money } from "@app/shared";
import { apiBaseUrl, getApiClient } from "../../lib/api";
import { guarded } from "../../lib/apiResult";

// Llamadas de la Cartera de un viaje. Ninguna lanza: devuelven `ApiResult`. Nunca se registra lo
// que viaja (títulos, localizadores, códigos ni ficheros).
//
// Los tipos copian `packages/contracts/src/cartera.ts` (la app no puede importar la raíz del
// paquete): cuando las rutas de reservas estén en el cliente generado (`pnpm contracts:generate`
// tras registrarlas en la API) se sustituyen por los de `paths`.

export type BookingKind = (typeof BOOKING_KINDS)[number];
export type BookingVisibility = (typeof BOOKING_VISIBILITIES)[number];
export type BookingCodeFormat = (typeof BOOKING_CODE_FORMATS)[number];
export type BookingFileType = (typeof BOOKING_FILE_TYPES)[number];
export type BookingCode = { text: string; format: BookingCodeFormat };

export type BookingFields = {
  kind: BookingKind;
  title: string;
  /** `YYYY-MM-DD` y `HH:mm` locales, tal como vienen en la reserva, sin zona. */
  startDate: string;
  startTime: string | null;
  endDate: string | null;
  endTime: string | null;
  locator: string | null;
  notes: string | null;
  price: Money | null;
  code: BookingCode | null;
  visibility: BookingVisibility;
};

export type BookingInput = BookingFields & { id?: string };
export type BookingFile = {
  id: string;
  contentType: BookingFileType;
  size: number;
  position: number;
};
export type Booking = BookingFields & {
  id: string;
  tripId: string;
  files: BookingFile[];
  createdBy: { name: string } | null;
  mine: boolean;
  updatedAt: string;
};
export type BookingList = { bookings: Booking[] };

/** Fichero elegido en el móvil, listo para subir. */
export type LocalFile = { uri: string; name: string; type: BookingFileType };

type Raw<T> = { data?: T; error?: unknown; response: Response };
type Init = { params: { path: Record<string, string> }; body?: unknown };
// El cliente tipado aún no conoce las rutas de reservas (ver arriba): se llaman sin sus tipos.
type UntypedClient = Record<
  "GET" | "POST" | "PUT" | "DELETE",
  (path: string, init: Init) => Promise<Raw<unknown>>
>;

async function call<T>(method: keyof UntypedClient, path: string, init: Init): Promise<Raw<T>> {
  const client = getApiClient() as unknown as UntypedClient;
  return (await client[method](path, init)) as Raw<T>;
}

const LIST = "/v1/viajes/{tripId}/reservas";
const ONE = "/v1/viajes/{tripId}/reservas/{bookingId}";
const FILES = "/v1/viajes/{tripId}/reservas/{bookingId}/ficheros";
const FILE = "/v1/viajes/{tripId}/reservas/{bookingId}/ficheros/{fileId}";

const tripParams = (tripId: string) => ({ params: { path: { tripId } } });
const bookingParams = (tripId: string, bookingId: string) => ({
  params: { path: { tripId, bookingId } },
});

export const listBookings = async (tripId: string) =>
  await guarded(async () => await call<BookingList>("GET", LIST, tripParams(tripId)));

export const getBooking = async (tripId: string, bookingId: string) =>
  await guarded(async () => await call<Booking>("GET", ONE, bookingParams(tripId, bookingId)));

/** Con `id` del cliente: repetir el mismo envío devuelve la misma reserva (201). */
export const createBooking = async (tripId: string, body: BookingInput) =>
  await guarded(async () => await call<Booking>("POST", LIST, { ...tripParams(tripId), body }));

export const updateBooking = async (tripId: string, bookingId: string, body: BookingFields) =>
  await guarded(
    async () => await call<Booking>("PUT", ONE, { ...bookingParams(tripId, bookingId), body }),
  );

export const deleteBooking = async (tripId: string, bookingId: string) =>
  await guarded<undefined>(
    async () => await call<undefined>("DELETE", ONE, bookingParams(tripId, bookingId)),
  );

/**
 * Sube un fichero (`multipart/form-data`) con su `id` del cliente: repetirlo no lo duplica.
 * 413 `FILE_TOO_LARGE`, 415 `UNSUPPORTED_FILE_TYPE`, 422 `TOO_MANY_FILES`.
 */
export const uploadBookingFile = async (
  tripId: string,
  bookingId: string,
  fileId: string,
  file: LocalFile,
) =>
  await guarded(async () => {
    const form = new FormData();
    form.append("id", fileId);
    // React Native sube el fichero desde su `uri`.
    form.append("file", file);
    return await call<Booking>("POST", FILES, { ...bookingParams(tripId, bookingId), body: form });
  });

export const deleteBookingFile = async (tripId: string, bookingId: string, fileId: string) =>
  await guarded<undefined>(
    async () =>
      await call<undefined>("DELETE", FILE, { params: { path: { tripId, bookingId, fileId } } }),
  );

/**
 * Dirección del fichero de una reserva en la API. Se pide con la cabecera de la sesión (los
 * ficheros nunca son públicos). Única puerta a los ficheros: la caché del móvil la sustituirá.
 */
export function bookingFileUri(tripId: string, bookingId: string, fileId: string): string {
  const path = FILE.replace("{tripId}", encodeURIComponent(tripId))
    .replace("{bookingId}", encodeURIComponent(bookingId))
    .replace("{fileId}", encodeURIComponent(fileId));
  return `${apiBaseUrl()}${path}`;
}
