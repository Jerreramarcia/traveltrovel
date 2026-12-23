import type { Booking, BookingFile } from "../domain/booking.js";

export interface BookingRepository {
  /**
   * Guarda la reserva (sin ficheros) y devuelve `true`; si ya hay una con ese id, no escribe nada
   * y devuelve `false` (también si otra petición la acaba de guardar).
   */
  insertBooking(b: Booking): Promise<boolean>;
  /** Actualiza los campos de la reserva (no sus ficheros); `false` si ya no existe. */
  updateBooking(b: Booking): Promise<boolean>;
  /** Borra la reserva y, en cascada, las filas de sus ficheros. */
  deleteBooking(id: string): Promise<void>;
  /**
   * Con sus ficheros. Con `lock`, dentro de una transacción, bloquea la fila hasta el final: otra
   * subida a la misma reserva espera y luego cuenta lo que esta dejó.
   */
  findBooking(id: string, options?: { lock?: boolean }): Promise<Booking | null>;
  /**
   * Las del grupo y las privadas de `viewerProfileId`, por `startDate`, luego `startTime` (sin hora
   * primero) y luego `createdAt`.
   */
  listVisible(tripId: string, viewerProfileId: string): Promise<Booking[]>;
  /** Privadas de esa cuenta: en un viaje o, sin `tripId`, en todos. */
  listPrivateOf(ownerProfileId: string, tripId?: string): Promise<Booking[]>;
  /** Las que creó esa cuenta, en todos sus viajes (exportación). */
  listCreatedBy(profileId: string): Promise<Booking[]>;
  /** Quita una cuenta borrada de las reservas del grupo: `ownerProfileId` y `createdBy` a `null`. */
  forgetProfile(profileId: string): Promise<void>;

  /** Como `insertBooking`: `false` si ya hay un fichero con ese id. */
  insertFile(f: BookingFile): Promise<boolean>;
  findFile(id: string): Promise<BookingFile | null>;
  deleteFile(id: string): Promise<void>;

  /** Borra las reservas del viaje y sus ficheros (filas). */
  deleteTripData(tripId: string): Promise<void>;

  /** Ejecuta `fn` en una sola transacción; dentro hay que usar el repositorio recibido. */
  withTransaction<T>(fn: (repo: BookingRepository) => Promise<T>): Promise<T>;
}
