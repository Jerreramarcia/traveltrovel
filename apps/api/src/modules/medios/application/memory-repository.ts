import type { Memory, MemoryChanges } from "../domain/memory.js";

export interface MemoryRepository {
  /** Guarda el recuerdo y devuelve `true`; si ya hay uno con ese id, no escribe y devuelve `false`. */
  insert(m: Memory): Promise<boolean>;
  find(id: string): Promise<Memory | null>;
  /** Aplica los cambios y devuelve el recuerdo como queda, o `null` si ya no existe. */
  update(id: string, changes: MemoryChanges, updatedAt: Date): Promise<Memory | null>;
  delete(id: string): Promise<void>;
  /** Todos los recuerdos del viaje, por `createdAt` y luego `id`. */
  listByTrip(tripId: string): Promise<Memory[]>;
  /** Los que escribió esa cuenta, en todos sus viajes (exportación). */
  listByAuthor(profileId: string): Promise<Memory[]>;
  /** Quita una cuenta borrada de sus recuerdos: `authorProfileId` a `null`. */
  forgetProfile(profileId: string): Promise<void>;
  /** Borra los recuerdos del viaje (filas). */
  deleteTripData(tripId: string): Promise<void>;
}
