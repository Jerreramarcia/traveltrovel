import { DomainError } from "@app/shared";
import type { FileStorage } from "../../../platform/file-storage.js";
import {
  bookingPrefix,
  type Booking,
  type BookingFields,
  type BookingFileType,
} from "../domain/booking.js";
import type { BookingRepository } from "./booking-repository.js";
import {
  checkCanWrite,
  FORMER_MEMBER,
  memberRole,
  visibleOrNotFound,
  type TripMembers,
} from "./trip-members.js";

export type CarteraDeps = {
  repo: BookingRepository;
  members: TripMembers;
  storage: FileStorage;
  newId(): string;
  now(): Date;
};

/** Lo que llega al crear: los campos y, opcional, el id (UUID v7) que eligió la app. */
export type BookingInput = BookingFields & { id?: string };

/** Una reserva lista para la respuesta: sin claves de almacenamiento ni ids de cuenta. */
export type BookingView = BookingFields & {
  id: string;
  tripId: string;
  files: { id: string; contentType: BookingFileType; size: number; position: number }[];
  createdBy: { name: string } | null;
  mine: boolean;
  updatedAt: Date;
};

const notFound = () => new DomainError("NOT_FOUND", "No encontrado", 404);
/** Sin detalles: no se dice nada del registro que ya tiene ese id. */
export const idConflict = () => new DomainError("ID_CONFLICT", "Ese id ya está en uso", 409);

export function toBookingView(
  b: Booking,
  profileId: string,
  names: Map<string, string>,
): BookingView {
  return {
    id: b.id,
    tripId: b.tripId,
    kind: b.kind,
    title: b.title,
    startDate: b.startDate,
    startTime: b.startTime,
    endDate: b.endDate,
    endTime: b.endTime,
    locator: b.locator,
    notes: b.notes,
    price: b.price ? { ...b.price } : null,
    code: b.code ? { ...b.code } : null,
    visibility: b.visibility,
    files: b.files.map((f) => ({
      id: f.id,
      contentType: f.contentType,
      size: f.size,
      position: f.position,
    })),
    createdBy: b.createdBy === null ? null : { name: names.get(b.createdBy) ?? FORMER_MEMBER },
    mine: b.ownerProfileId === profileId,
    updatedAt: b.updatedAt,
  };
}

/** La reserva como respuesta, con los nombres del viaje. */
export async function viewOf(
  deps: Pick<CarteraDeps, "members">,
  b: Booking,
  profileId: string,
): Promise<BookingView> {
  return toBookingView(b, profileId, await deps.members.namesOf(b.tripId));
}

const fieldsOf = (input: BookingInput): BookingFields => ({
  kind: input.kind,
  title: input.title,
  startDate: input.startDate,
  startTime: input.startTime,
  endDate: input.endDate,
  endTime: input.endTime,
  locator: input.locator,
  notes: input.notes,
  price: input.price ? { ...input.price } : null,
  code: input.code ? { ...input.code } : null,
  visibility: input.visibility,
});

/** Lo que la persona escribió, en una forma comparable (para reconocer un reintento). */
const contentKey = (f: BookingFields) =>
  JSON.stringify([
    f.kind,
    f.title,
    f.startDate,
    f.startTime,
    f.endDate,
    f.endTime,
    f.locator,
    f.notes,
    f.price?.amountMinor ?? null,
    f.price?.currency ?? null,
    f.code?.text ?? null,
    f.code?.format ?? null,
    f.visibility,
  ]);

/**
 * Una creación con un id que ya existe: si es la misma (mismo viaje, mismo autor y mismo
 * contenido) es un reintento y devuelve lo guardado; si no, 409 `ID_CONFLICT`.
 */
function replayOf(existing: Booking, profileId: string, tripId: string, input: BookingInput) {
  if (
    existing.tripId !== tripId ||
    existing.createdBy !== profileId ||
    contentKey(existing) !== contentKey(fieldsOf(input))
  ) {
    throw idConflict();
  }
  return existing;
}

/** Las del grupo y las privadas propias; las privadas de otras personas no aparecen. */
export async function listBookings(
  deps: CarteraDeps,
  profileId: string,
  tripId: string,
): Promise<BookingView[]> {
  await memberRole(deps.members, profileId, tripId);
  const [list, names] = await Promise.all([
    deps.repo.listVisible(tripId, profileId),
    deps.members.namesOf(tripId),
  ]);
  return list.map((b) => toBookingView(b, profileId, names));
}

export async function getBooking(
  deps: CarteraDeps,
  profileId: string,
  tripId: string,
  bookingId: string,
): Promise<BookingView> {
  await memberRole(deps.members, profileId, tripId);
  const b = visibleOrNotFound(await deps.repo.findBooking(bookingId), tripId, profileId);
  return viewOf(deps, b, profileId);
}

/**
 * Crea una reserva. Del grupo: organizador y viajero; privada: cualquier miembro activo. Con
 * `input.id`, reintentar la misma creación devuelve la reserva ya guardada y cualquier otro choque
 * de id es 409 `ID_CONFLICT`.
 */
export async function createBooking(
  deps: CarteraDeps,
  profileId: string,
  tripId: string,
  input: BookingInput,
): Promise<BookingView> {
  const role = await memberRole(deps.members, profileId, tripId);
  checkCanWrite(role, input.visibility);
  if (input.id !== undefined) {
    const existing = await deps.repo.findBooking(input.id);
    if (existing) return viewOf(deps, replayOf(existing, profileId, tripId, input), profileId);
  }
  const now = deps.now();
  const booking: Booking = {
    id: input.id ?? deps.newId(),
    tripId,
    ownerProfileId: profileId,
    ...fieldsOf(input),
    createdBy: profileId,
    createdAt: now,
    updatedAt: now,
    files: [],
  };
  if (!(await deps.repo.insertBooking(booking))) {
    // Otra petición guardó ese id entre la comprobación y la escritura.
    const raced = await deps.repo.findBooking(booking.id);
    if (!raced) throw idConflict();
    return viewOf(deps, replayOf(raced, profileId, tripId, input), profileId);
  }
  return viewOf(deps, booking, profileId);
}

/**
 * La reserva que se va a cambiar o borrar, con el permiso comprobado: 404 si no existe en ese
 * viaje o es privada de otra persona; 403 si es del grupo y el rol no basta.
 */
async function loadWritable(
  deps: CarteraDeps,
  profileId: string,
  tripId: string,
  bookingId: string,
) {
  const role = await memberRole(deps.members, profileId, tripId);
  const booking = visibleOrNotFound(await deps.repo.findBooking(bookingId), tripId, profileId);
  checkCanWrite(role, booking.visibility);
  return { role, booking };
}

/**
 * Edita los campos (no los ficheros). Hace falta permiso sobre la reserva tal como está y tal
 * como queda: pasarla al grupo pide ser organizador o viajero, y pasar al privado una del grupo
 * solo puede quien la creó (nunca cambia de dueña: nadie se queda con la reserva de otra persona).
 */
export async function updateBooking(
  deps: CarteraDeps,
  profileId: string,
  tripId: string,
  bookingId: string,
  input: BookingFields,
): Promise<BookingView> {
  const { role, booking } = await loadWritable(deps, profileId, tripId, bookingId);
  checkCanWrite(role, input.visibility);
  if (input.visibility === "private" && booking.ownerProfileId !== profileId) {
    throw new DomainError("FORBIDDEN", "Sin permiso", 403);
  }
  const next: Booking = { ...booking, ...fieldsOf(input), updatedAt: deps.now() };
  if (!(await deps.repo.updateBooking(next))) throw notFound();
  return viewOf(deps, next, profileId);
}

/** Borra la reserva: primero las filas y luego sus ficheros de `FileStorage`. */
export async function deleteBooking(
  deps: CarteraDeps,
  profileId: string,
  tripId: string,
  bookingId: string,
): Promise<void> {
  const { booking } = await loadWritable(deps, profileId, tripId, bookingId);
  await deps.repo.deleteBooking(booking.id);
  await deps.storage.deletePrefix(bookingPrefix(tripId, booking.id));
}

export { loadWritable };
