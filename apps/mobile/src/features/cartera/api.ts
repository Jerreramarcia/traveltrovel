import type { paths } from "@app/contracts/client";
import { apiBaseUrl, getApiClient, getUploadClient } from "../../lib/api";
import { acceptIfAlreadyDone, guarded } from "../../lib/apiResult";
import { localFilePart } from "../../lib/localFilePart";

// Llamadas de la Cartera de un viaje. Ninguna lanza: devuelven `ApiResult`. Nunca se registra lo
// que viaja (títulos, localizadores, códigos ni ficheros). Los tipos salen del cliente generado.

type Json<T> = T extends { content: { "application/json": infer B } } ? B : never;
type Body<T> = NonNullable<T> extends { content: { "application/json": infer B } } ? B : never;

const LIST = "/v1/viajes/{tripId}/reservas";
const ONE = "/v1/viajes/{tripId}/reservas/{bookingId}";
const FILES = "/v1/viajes/{tripId}/reservas/{bookingId}/ficheros";
const FILE = "/v1/viajes/{tripId}/reservas/{bookingId}/ficheros/{fileId}";

export type BookingList = Json<paths[typeof LIST]["get"]["responses"][200]>;
export type Booking = BookingList["bookings"][number];
export type BookingFile = Booking["files"][number];
export type BookingKind = Booking["kind"];
export type BookingVisibility = Booking["visibility"];
export type BookingCode = NonNullable<Booking["code"]>;
export type BookingCodeFormat = BookingCode["format"];
export type BookingFileType = BookingFile["contentType"];
/** Campos de una reserva que se editan (`PUT`). */
export type BookingFields = Body<paths[typeof ONE]["put"]["requestBody"]>;
/** Reserva nueva (`POST`), con el `id` del cliente. */
export type BookingInput = Body<paths[typeof LIST]["post"]["requestBody"]>;
type BookingFileUpload = NonNullable<
  paths[typeof FILES]["post"]["requestBody"]
>["content"]["multipart/form-data"];

/** Fichero elegido en el móvil, listo para subir. */
export type LocalFile = { uri: string; name: string; type: BookingFileType };

const tripParams = (tripId: string) => ({ params: { path: { tripId } } });
const bookingParams = (tripId: string, bookingId: string) => ({
  params: { path: { tripId, bookingId } },
});

export const listBookings = async (tripId: string) =>
  await guarded(async () => await getApiClient().GET(LIST, tripParams(tripId)));

export const getBooking = async (tripId: string, bookingId: string) =>
  await guarded(async () => await getApiClient().GET(ONE, bookingParams(tripId, bookingId)));

/**
 * Con `id` del cliente: repetir el mismo envío devuelve la misma reserva (201). Si el servidor
 * contesta 409 `ID_CONFLICT` pero la reserva que tiene es la que se mandó, cuenta como hecho.
 */
export const createBooking = async (tripId: string, body: BookingInput) => {
  const created = await guarded(
    async () => await getApiClient().POST(LIST, { ...tripParams(tripId), body }),
  );
  return await acceptIfAlreadyDone(created, async () => {
    if (body.id === undefined) return null;
    const stored = await getBooking(tripId, body.id);
    if (!stored.ok || !stored.data.mine) return null;
    const same = (Object.keys(body) as (keyof BookingInput)[]).every(
      (key) => JSON.stringify(body[key]) === JSON.stringify(stored.data[key]),
    );
    return same ? stored.data : null;
  });
};

export const updateBooking = async (tripId: string, bookingId: string, body: BookingFields) =>
  await guarded(
    async () => await getApiClient().PUT(ONE, { ...bookingParams(tripId, bookingId), body }),
  );

export const deleteBooking = async (tripId: string, bookingId: string) =>
  await guarded<undefined>(
    async () => await getApiClient().DELETE(ONE, bookingParams(tripId, bookingId)),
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
) => {
  const uploaded = await sendBookingFile(tripId, bookingId, fileId, file);
  // 409 `ID_CONFLICT`: si el fichero ya está en la reserva con ese tipo, el envío anterior llegó.
  return await acceptIfAlreadyDone(uploaded, async () => {
    const stored = await getBooking(tripId, bookingId);
    const there =
      stored.ok &&
      stored.data.files.some((item) => item.id === fileId && item.contentType === file.type);
    return stored.ok && there ? stored.data : null;
  });
};

const sendBookingFile = async (
  tripId: string,
  bookingId: string,
  fileId: string,
  file: LocalFile,
) =>
  await guarded(async () => {
    const form = new FormData();
    form.append("id", fileId);
    // Se lee del disco al enviar (`localFilePart`, lo que entiende el `fetch` de Expo).
    form.append("file", localFilePart(file));
    // El cliente manda el `FormData` tal cual: el tipo generado describe sus campos. Por el
    // cliente de subidas, con su propio plazo.
    return await getUploadClient().POST(FILES, {
      ...bookingParams(tripId, bookingId),
      body: form as unknown as BookingFileUpload,
    });
  });

export const deleteBookingFile = async (tripId: string, bookingId: string, fileId: string) =>
  await guarded<undefined>(
    async () =>
      await getApiClient().DELETE(FILE, { params: { path: { tripId, bookingId, fileId } } }),
  );

const EXTENSIONS: Record<BookingFileType, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
};

/** Clave del fichero de una reserva en la caché del móvil (como en R2, con su extensión). */
export function bookingFileKey(tripId: string, bookingId: string, file: BookingFile): string {
  return `trips/${tripId}/bookings/${bookingId}/${file.id}.${EXTENSIONS[file.contentType]}`;
}

/**
 * Dirección del fichero de una reserva en la API. Se pide con la cabecera de la sesión (los
 * ficheros nunca son públicos); en el móvil se guarda en la caché de la cuenta (`fileCache`).
 */
export function bookingFileUri(tripId: string, bookingId: string, fileId: string): string {
  const path = FILE.replace("{tripId}", encodeURIComponent(tripId))
    .replace("{bookingId}", encodeURIComponent(bookingId))
    .replace("{fileId}", encodeURIComponent(fileId));
  return `${apiBaseUrl()}${path}`;
}
