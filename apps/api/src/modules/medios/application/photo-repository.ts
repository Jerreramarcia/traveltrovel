import type { PlacedBy, Photo, PhotoPlacement } from "../domain/photo.js";

/** Posición en la lista de fotos de un viaje: la última foto de la página anterior. */
export type PhotoCursor = { takenAt: string | null; id: string };

export interface PhotoRepository {
  /**
   * Guarda la foto y devuelve `true`; si ya hay una con ese id, no escribe nada y devuelve `false`
   * (también si otra petición la acaba de guardar).
   */
  insert(p: Photo): Promise<boolean>;
  find(id: string): Promise<Photo | null>;
  /** Cambia día y parada; devuelve la foto como queda, o `null` si ya no existe. */
  /** Con `placedBy`, cambia también cómo se colocó (moverla a mano la deja en `manual`). */
  updatePlacement(
    id: string,
    placement: PhotoPlacement,
    placedBy?: PlacedBy,
  ): Promise<Photo | null>;
  delete(id: string): Promise<void>;
  /**
   * Cuántas fotos tiene el viaje. Con `lock`, dentro de una transacción, serializa hasta el final
   * las subidas al mismo viaje: otra espera y luego cuenta lo que esta dejó.
   */
  countInTrip(tripId: string, options?: { lock?: boolean }): Promise<number>;
  /**
   * Hasta `limit` fotos del viaje por `takenAt` ascendente (las sin `takenAt` al final) y luego
   * `id`, a partir de la siguiente a `after`.
   */
  listPage(tripId: string, options: { after: PhotoCursor | null; limit: number }): Promise<Photo[]>;
  /** Todas las fotos del viaje (a lo sumo `TRIP_MAX_PHOTOS`), en el orden de `listPage`. */
  listAllInTrip(tripId: string): Promise<Photo[]>;
  /** Suma de bytes de todas las fotos grandes guardadas (aviso de espacio). */
  totalBytes(): Promise<number>;
  /** Las que subió esa cuenta, en todos sus viajes (exportación). */
  listUploadedBy(profileId: string): Promise<Photo[]>;
  /** Quita una cuenta borrada de sus fotos: `uploadedBy` a `null`. */
  forgetProfile(profileId: string): Promise<void>;
  /** Borra las fotos del viaje (filas). */
  deleteTripData(tripId: string): Promise<void>;
  /** Ejecuta `fn` en una sola transacción; dentro hay que usar el repositorio recibido. */
  withTransaction<T>(fn: (repo: PhotoRepository) => Promise<T>): Promise<T>;
}
