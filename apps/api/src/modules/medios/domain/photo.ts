import { DomainError } from "@app/shared";

/** Cómo se colocó una foto en su parada: por la ubicación del móvil, por la hora o a mano. */
export type PlacedBy = "gps" | "time" | "manual";

/**
 * Una foto del álbum del viaje. Los bytes van en `FileStorage`: la grande bajo `storageKey` y la
 * miniatura bajo `thumbKey`. `dayNumber` y `stopId` los calcula la app antes de subir (o la
 * persona con «Colocar»); una `stopId` que ya no está en el viaje se lee como «sin parada».
 */
export type Photo = {
  id: string;
  tripId: string;
  /** Quien la subió; `null` si borró su cuenta («Foto de alguien que ya no está»). */
  uploadedBy: string | null;
  dayNumber: number | null;
  stopId: string | null;
  /** Recuerdo del diario al que pertenece, o `null` si es una foto suelta del álbum. */
  memoryId: string | null;
  /** `YYYY-MM-DDTHH:mm`, hora local de la cámara sin zona, o `null`. */
  takenAt: string | null;
  storageKey: string;
  thumbKey: string;
  width: number;
  height: number;
  /** Bytes de la foto grande. */
  size: number;
  createdAt: Date;
  /**
   * Cómo se colocó al subirla (lo dice la app). Nunca se guardan coordenadas. Sin la clave (las de
   * antes de la 6b), cuenta como «a mano».
   */
  placedBy?: PlacedBy | null;
};

/** Día y parada de una foto (subir y recolocar). */
export type PhotoPlacement = Pick<Photo, "dayNumber" | "stopId">;

/** Prefijo de los ficheros de todas las fotos de un viaje. */
export const tripPhotosPrefix = (tripId: string) => `trips/${tripId}/photos/`;

/**
 * Claves de un intento de subida. Cada intento escribe en las suyas (`attemptId` es nuevo cada
 * vez): dos subidas a la vez con el mismo id de foto nunca pisan los bytes de la otra, y la fila
 * que gana apunta siempre a los bytes que subió ella.
 */
export const photoKeys = (tripId: string, photoId: string, attemptId: string) => {
  const base = `${tripPhotosPrefix(tripId)}${photoId}/${attemptId}`;
  return { storageKey: base, thumbKey: `${base}-thumb` };
};

const TAKEN_AT = /^(\d{4})-(\d{2})-(\d{2})T([01]\d|2[0-3]):([0-5]\d)$/;

/** `YYYY-MM-DDTHH:mm` con una fecha que existe (el contrato solo mira la forma). */
export function isValidTakenAt(value: string): boolean {
  const m = TAKEN_AT.exec(value);
  if (!m) return false;
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

const invalid = (message: string) => new DomainError("INVALID_REQUEST", message, 400);

/**
 * Comprueba la colocación contra el viaje tal como está: `dayNumber` entre 1 y los días del viaje
 * y `stopId` una de sus paradas. Si no, 400 `INVALID_REQUEST`.
 */
export function checkPlacement(
  placement: PhotoPlacement,
  trip: { days: number; stopIds: ReadonlySet<string> },
): void {
  if (
    placement.dayNumber !== null &&
    (placement.dayNumber < 1 || placement.dayNumber > trip.days)
  ) {
    throw invalid("El día no es del viaje");
  }
  if (placement.stopId !== null && !trip.stopIds.has(placement.stopId)) {
    throw invalid("La parada no es del viaje");
  }
}

export function checkTakenAt(takenAt: string | null): void {
  if (takenAt !== null && !isValidTakenAt(takenAt)) throw invalid("La fecha de la foto no existe");
}
