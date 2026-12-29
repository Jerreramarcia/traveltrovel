import type { Video } from "../domain/video.js";

export interface VideoRepository {
  /** Guarda el vídeo y devuelve `true`; si ya hay uno con ese id, no escribe y devuelve `false`. */
  insert(v: Video): Promise<boolean>;
  find(id: string): Promise<Video | null>;
  /**
   * Deja lista una pendiente con su vídeo guardado; `true` si lo hizo, `false` si ya no existe o
   * ya estaba lista (otra petición llegó antes).
   */
  markReady(
    id: string,
    file: { storageKey: string; size: number; durationSeconds: number },
  ): Promise<boolean>;
  /** Todos los vídeos del viaje (listos y pendientes), por `createdAt` y luego `id`. */
  listByTrip(tripId: string): Promise<Video[]>;
  /** Las pendientes del viaje creadas antes de `before`. */
  listStalePending(tripId: string, before: Date): Promise<Video[]>;
  delete(id: string): Promise<void>;
  /** Suma de bytes de todos los vídeos listos (aviso de espacio). */
  totalBytes(): Promise<number>;
  /** Los que subió esa cuenta, en todos sus viajes (exportación). */
  listUploadedBy(profileId: string): Promise<Video[]>;
  /** Quita una cuenta borrada de sus vídeos: `uploadedBy` a `null`. */
  forgetProfile(profileId: string): Promise<void>;
  /** Borra los vídeos del viaje (filas). */
  deleteTripData(tripId: string): Promise<void>;
}
