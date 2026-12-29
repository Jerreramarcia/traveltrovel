/**
 * Un vídeo del viaje (de un recuerdo o de una parada). Los bytes van en `FileStorage`: el vídeo
 * (ya sin ubicación) bajo `storageKey` y su portada JPEG bajo `posterKey`. La subida es en dos
 * pasos: primero la fila con la portada (`ready: false`, sin `storageKey`, tamaño y duración 0)
 * y luego el vídeo por PUT, que la deja lista. Una pendiente solo la ve quien la subió.
 */
export type Video = {
  id: string;
  tripId: string;
  /** Quien lo subió; `null` si borró su cuenta. */
  uploadedBy: string | null;
  memoryId: string | null;
  dayNumber: number | null;
  stopId: string | null;
  /** `YYYY-MM-DDTHH:mm`, hora local de la cámara sin zona, o `null`. */
  takenAt: string | null;
  /** `false` hasta que llega el vídeo. */
  ready: boolean;
  /** La de `mvhd`, no la que dice el cliente; 0 mientras está pendiente. */
  durationSeconds: number;
  width: number;
  height: number;
  /** Bytes del vídeo guardado; 0 mientras está pendiente. */
  size: number;
  /** `null` mientras está pendiente. */
  storageKey: string | null;
  posterKey: string;
  createdAt: Date;
};

/** Total guardado en `medios` a partir del cual se avisa (8 GB). */
export const STORAGE_WARN_BYTES = 8_589_934_592;

/** Más largo que esto (30 s con medio segundo de margen por redondeos de la cámara) no se guarda. */
export const VIDEO_DURATION_LIMIT_SECONDS = 30.5;

/** Una fila pendiente de más de 24 h es basura: se borra al empezar la siguiente subida del viaje. */
export const PENDING_VIDEO_TTL_MS = 24 * 60 * 60 * 1000;

/** Prefijo de los ficheros de todos los vídeos de un viaje. */
export const tripVideosPrefix = (tripId: string) => `trips/${tripId}/videos/`;

/** Claves de un intento de subida (como las de las fotos: cada intento escribe en las suyas). */
export const videoKeys = (tripId: string, videoId: string, attemptId: string) => {
  const base = `${tripVideosPrefix(tripId)}${videoId}/${attemptId}`;
  return { storageKey: base, posterKey: `${base}-poster` };
};

export type ByteRange =
  { kind: "full" } | { kind: "range"; offset: number; length: number } | { kind: "unsatisfiable" };

/**
 * `Range: bytes=…` de un solo tramo contra el tamaño del fichero. Sin cabecera, con otra unidad,
 * con varios tramos o mal escrita se sirve entero (la RFC lo permite); un tramo que empieza
 * pasado el final o un sufijo de 0 bytes es «no satisfacible» (416). El final se recorta al fichero.
 */
export function parseByteRange(header: string | undefined, size: number): ByteRange {
  if (!header) return { kind: "full" };
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || (match[1] === "" && match[2] === "")) return { kind: "full" };
  const [, first = "", last = ""] = match;
  if (first === "") {
    const suffix = Number(last);
    if (suffix === 0 || size === 0) return { kind: "unsatisfiable" };
    const length = Math.min(suffix, size);
    return { kind: "range", offset: size - length, length };
  }
  const offset = Number(first);
  const end = last === "" ? size - 1 : Number(last);
  if (offset >= size) return { kind: "unsatisfiable" };
  if (end < offset) return { kind: "full" };
  return { kind: "range", offset, length: Math.min(end, size - 1) - offset + 1 };
}
