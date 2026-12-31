import type { Stop, Trip } from "../domain/trip.js";

export interface TripRepository {
  findById(id: string): Promise<Trip | null>;
  /**
   * Como `findById`, y dentro de `withTransaction` bloquea la fila del viaje hasta el final de la
   * transacción: las escrituras sobre un mismo viaje se serializan. Fuera de una transacción no bloquea.
   */
  findByIdForUpdate(id: string): Promise<Trip | null>;
  /** Los viajes con esos ids, incluidos los archivados, por fecha de inicio ascendente. Ignora los que no existen. */
  listByIds(ids: string[]): Promise<Trip[]>;
  /** Los viajes cuyo `endDate` está entre `from` y `to` (`YYYY-MM-DD`, incluidos), archivados también, por `endDate` e id. */
  listEndingBetween(from: string, to: string): Promise<Trip[]>;
  insert(trip: Trip): Promise<void>;
  /** Sustituye todos los campos del viaje. `false` si no existe. */
  update(trip: Trip): Promise<boolean>;
  /** Borra el viaje y sus paradas. `false` si no existe. */
  delete(id: string): Promise<boolean>;
  /** Los ids de los viajes que creó una persona, archivados incluidos. */
  listIdsByOwner(ownerProfileId: string): Promise<string[]>;
  /** Pone `authorName` como nombre del autor en el plan de origen de los viajes cuyo plan es uno de `planIds`. */
  anonymizeSourcePlanAuthor(planIds: string[], authorName: string): Promise<void>;
  /** Por día y posición ascendentes. */
  getStops(tripId: string): Promise<Stop[]>;
  /** Si hay una parada con ese id en cualquier viaje (para distinguir un reintento de un choque de id). */
  stopExists(stopId: string): Promise<boolean>;
  /**
   * Sustituye de forma atómica las paradas de `dayNumbers` por `stops`; las de otros días no
   * se tocan. Cada parada debe ser del viaje y de uno de esos días (si no, lanza `Error`).
   * Guarda `position` tal como llega.
   */
  replaceDayStops(tripId: string, dayNumbers: number[], stops: Stop[]): Promise<void>;
  /**
   * Ejecuta `fn` con un repositorio que opera en una sola transacción: si `fn` lanza, no
   * queda nada. Dentro hay que usar el repositorio recibido, no este.
   */
  withTransaction<T>(fn: (repo: TripRepository) => Promise<T>): Promise<T>;
}
