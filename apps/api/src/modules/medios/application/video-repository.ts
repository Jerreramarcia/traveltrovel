import type { Video } from "../domain/video.js";

export interface VideoRepository {
  /** Guarda el vídeo y devuelve `true`; si ya hay uno con ese id, no escribe y devuelve `false`. */
  insert(v: Video): Promise<boolean>;
  find(id: string): Promise<Video | null>;
  delete(id: string): Promise<void>;
  /** Suma de bytes de todos los vídeos guardados (aviso de espacio). */
  totalBytes(): Promise<number>;
  /** Los que subió esa cuenta, en todos sus viajes (exportación). */
  listUploadedBy(profileId: string): Promise<Video[]>;
  /** Quita una cuenta borrada de sus vídeos: `uploadedBy` a `null`. */
  forgetProfile(profileId: string): Promise<void>;
  /** Borra los vídeos del viaje (filas). */
  deleteTripData(tripId: string): Promise<void>;
}
