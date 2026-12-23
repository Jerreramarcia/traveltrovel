import { BOOKING_MAX_FILES } from "@app/contracts";
import { DomainError } from "@app/shared";
import { bookingFileKey, type BookingFile, type BookingFileType } from "../domain/booking.js";
import {
  idConflict,
  loadWritable,
  viewOf,
  type BookingView,
  type CarteraDeps,
} from "./booking-use-cases.js";
import { memberRole, visibleOrNotFound } from "./trip-members.js";

/** Un fichero ya leído y comprobado (tamaño y tipo real) por `readUpload`. */
export type BookingUpload = {
  /** Opcional: el id (UUID v7) que eligió la app, para reintentar sin duplicar. */
  id?: string;
  bytes: ArrayBuffer;
  contentType: BookingFileType;
};

const notFound = () => new DomainError("NOT_FOUND", "No encontrado", 404);
const tooMany = () =>
  new DomainError(
    "TOO_MANY_FILES",
    `Una reserva tiene como mucho ${String(BOOKING_MAX_FILES)} ficheros`,
    422,
  );

const sameBytes = (a: Uint8Array, b: Uint8Array) =>
  a.length === b.length && a.every((byte, i) => byte === b[i]);

/**
 * Un fichero con un id que ya existe: si es el mismo (misma reserva, mismo tipo y mismos bytes)
 * es un reintento; si no, 409 `ID_CONFLICT`.
 */
async function isReplay(
  deps: CarteraDeps,
  existing: BookingFile,
  bookingId: string,
  upload: BookingUpload,
): Promise<boolean> {
  if (
    existing.bookingId !== bookingId ||
    existing.contentType !== upload.contentType ||
    existing.size !== upload.bytes.byteLength
  ) {
    return false;
  }
  const stored = await deps.storage.get(existing.storageKey);
  if (!stored) return false;
  const bytes = new Uint8Array(await new Response(stored.body).arrayBuffer());
  return sameBytes(bytes, new Uint8Array(upload.bytes));
}

async function replayOrConflict(
  deps: CarteraDeps,
  profileId: string,
  existing: BookingFile,
  bookingId: string,
  upload: BookingUpload,
): Promise<BookingView> {
  if (!(await isReplay(deps, existing, bookingId, upload))) throw idConflict();
  const booking = await deps.repo.findBooking(bookingId);
  if (!booking) throw notFound();
  return viewOf(deps, booking, profileId);
}

/**
 * Añade un fichero a la reserva (mismo permiso que editarla). R2 nunca dentro de la transacción:
 * el fichero se escribe antes y, si la transacción falla, se borra. Dentro se bloquea la reserva y
 * se cuentan sus ficheros: dos subidas a la vez no pasan del tope. Con una función, el fichero se
 * lee después de autorizar: sin permiso, 404 o 403 antes que 413 o 415.
 */
export async function uploadBookingFile(
  deps: CarteraDeps,
  profileId: string,
  tripId: string,
  bookingId: string,
  source: BookingUpload | (() => Promise<BookingUpload>),
): Promise<BookingView> {
  const { booking } = await loadWritable(deps, profileId, tripId, bookingId);
  const upload = typeof source === "function" ? await source() : source;
  if (upload.id !== undefined) {
    const existing = await deps.repo.findFile(upload.id);
    if (existing) return replayOrConflict(deps, profileId, existing, bookingId, upload);
  }
  if (booking.files.length >= BOOKING_MAX_FILES) throw tooMany();

  const fileId = upload.id ?? deps.newId();
  const storageKey = bookingFileKey(tripId, bookingId, fileId);
  const size = upload.bytes.byteLength;
  await deps.storage.put(storageKey, upload.bytes, { contentType: upload.contentType, size });
  let raced: BookingFile | null;
  try {
    raced = await deps.repo.withTransaction(async (tx) => {
      const current = await tx.findBooking(bookingId, { lock: true });
      if (!current) throw notFound();
      if (current.files.length >= BOOKING_MAX_FILES) throw tooMany();
      const position = Math.max(-1, ...current.files.map((f) => f.position)) + 1;
      const file: BookingFile = {
        id: fileId,
        bookingId,
        storageKey,
        contentType: upload.contentType,
        size,
        position,
      };
      if (await tx.insertFile(file)) return null;
      // Otra petición guardó ese id entre la comprobación y la escritura.
      return await tx.findFile(fileId);
    });
  } catch (error) {
    await discard(deps, storageKey, fileId);
    throw error;
  }
  if (raced === null) {
    const saved = await deps.repo.findBooking(bookingId);
    if (!saved) throw notFound();
    return viewOf(deps, saved, profileId);
  }
  // El id lo guardó otra petición: si su fila apunta a otra clave, lo subido aquí sobra.
  if (raced.storageKey !== storageKey) await deps.storage.delete(storageKey);
  return replayOrConflict(deps, profileId, raced, bookingId, upload);
}

/**
 * Borra lo subido si ninguna fila lo usa: con el mismo id en la misma reserva, la clave es la del
 * fichero que guardó otra petición y no se toca.
 */
async function discard(deps: CarteraDeps, storageKey: string, fileId: string): Promise<void> {
  const owner = await deps.repo.findFile(fileId).catch(() => null);
  if (owner?.storageKey === storageKey) return;
  await deps.storage.delete(storageKey);
}

/** El fichero y su reserva, con el permiso de lectura comprobado. */
async function loadFile(
  deps: CarteraDeps,
  profileId: string,
  tripId: string,
  bookingId: string,
  fileId: string,
) {
  await memberRole(deps.members, profileId, tripId);
  const booking = visibleOrNotFound(await deps.repo.findBooking(bookingId), tripId, profileId);
  const file = booking.files.find((f) => f.id === fileId);
  if (!file) throw notFound();
  return file;
}

/** Los bytes de un fichero: lo descarga quien puede ver la reserva. */
export async function getBookingFile(
  deps: CarteraDeps,
  profileId: string,
  tripId: string,
  bookingId: string,
  fileId: string,
): Promise<{ id: string; body: ReadableStream; contentType: string; size: number }> {
  const file = await loadFile(deps, profileId, tripId, bookingId, fileId);
  const stored = await deps.storage.get(file.storageKey);
  if (!stored) throw notFound();
  return { id: file.id, body: stored.body, contentType: file.contentType, size: stored.size };
}

/** Quita un fichero (mismo permiso que editar la reserva): primero la fila, luego el fichero. */
export async function deleteBookingFile(
  deps: CarteraDeps,
  profileId: string,
  tripId: string,
  bookingId: string,
  fileId: string,
): Promise<BookingView> {
  const { booking } = await loadWritable(deps, profileId, tripId, bookingId);
  const file = booking.files.find((f) => f.id === fileId);
  if (!file) throw notFound();
  await deps.repo.deleteFile(file.id);
  await deps.storage.delete(file.storageKey);
  return viewOf(
    deps,
    { ...booking, files: booking.files.filter((f) => f.id !== fileId) },
    profileId,
  );
}
