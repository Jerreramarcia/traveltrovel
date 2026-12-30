import { DomainError } from "@app/shared";
import { inspectJpegMetadata } from "@app/shared";
import { inspectVideo, stripVideoMetadata } from "../../../platform/video.js";
import {
  parseByteRange,
  PENDING_VIDEO_TTL_MS,
  VIDEO_DURATION_LIMIT_SECONDS,
  videoKeys,
  type Video,
} from "../domain/video.js";
import { checkTakenAt, type PhotoPlacement } from "../domain/photo.js";
import { checkPlacementInTrip, type MediosDeps } from "./photo-use-cases.js";
import { checkCanChange, checkCanUpload, FORMER_MEMBER, memberRole } from "./trip-members.js";
import {
  assertMediaVisible,
  assertMemoryAccepts,
  assertOwnMemory,
  isPrivateMedia,
  privateMemories,
} from "./memory-access.js";
import { decodeCursor, mediaPage } from "./media-page.js";
import { warnIfStorageHigh } from "./storage-warning.js";

/** Lo que llega al subir, además de los ficheros. El id (UUID v7) lo elige la app. */
export type VideoInput = PhotoPlacement & {
  id: string;
  /** Recuerdo del diario al que se sube (de quien sube y del mismo viaje), o `null`. */
  memoryId: string | null;
  takenAt: string | null;
  width: number;
  height: number;
};

/** Un vídeo listo para la respuesta: sin claves de almacenamiento ni ids de cuenta. */
export type VideoView = PhotoPlacement & {
  id: string;
  tripId: string;
  memoryId: string | null;
  /** `false` hasta que llega el vídeo (paso 2). */
  ready: boolean;
  takenAt: string | null;
  durationSeconds: number;
  width: number;
  height: number;
  /** `null`: lo subió alguien que ya no está (borró su cuenta). */
  uploadedBy: { name: string } | null;
  mine: boolean;
  private: boolean;
  createdAt: Date;
};

const notFound = () => new DomainError("NOT_FOUND", "No encontrado", 404);
/** Sin detalles: no se dice nada del registro que ya tiene ese id. */
const idConflict = () => new DomainError("ID_CONFLICT", "Ese id ya está en uso", 409);
const unsupported = () =>
  new DomainError("UNSUPPORTED_FILE_TYPE", "Tipo de fichero no admitido", 415);
const tooLong = () => new DomainError("VIDEO_TOO_LONG", "El vídeo dura más de 30 segundos", 422);
const hasMetadata = () =>
  new DomainError("PHOTO_HAS_METADATA", "La portada lleva metadatos: hay que quitarlos antes", 422);

export function toView(
  v: Video,
  profileId: string,
  names: Map<string, string>,
  privateIds: ReadonlySet<string>,
): VideoView {
  return {
    id: v.id,
    tripId: v.tripId,
    memoryId: v.memoryId,
    ready: v.ready,
    dayNumber: v.dayNumber,
    stopId: v.stopId,
    takenAt: v.takenAt,
    durationSeconds: v.durationSeconds,
    width: v.width,
    height: v.height,
    uploadedBy: v.uploadedBy === null ? null : { name: names.get(v.uploadedBy) ?? FORMER_MEMBER },
    mine: v.uploadedBy === profileId,
    private: v.memoryId !== null && privateIds.has(v.memoryId),
    createdAt: v.createdAt,
  };
}

async function viewOf(deps: MediosDeps, v: Video, profileId: string): Promise<VideoView> {
  const names = await deps.members.namesOf(v.tripId);
  const own = (await isPrivateMedia(deps, v)) ? [v.memoryId as string] : [];
  return toView(v, profileId, names, new Set(own));
}

/** Compara lo guardado con `bytes` por trozos: no carga el vídeo entero otra vez en memoria. */
async function storedEquals(deps: MediosDeps, key: string, bytes: Uint8Array): Promise<boolean> {
  const stored = await deps.storage.get(key);
  if (!stored || stored.size !== bytes.length) return false;
  const reader = (stored.body as ReadableStream<Uint8Array>).getReader();
  let offset = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (offset + value.length > bytes.length) {
      await reader.cancel();
      return false;
    }
    for (let i = 0; i < value.length; i += 1) {
      if (value[i] !== bytes[offset + i]) {
        await reader.cancel();
        return false;
      }
    }
    offset += value.length;
  }
  return offset === bytes.length;
}

/**
 * Una subida del paso 1 con un id que ya existe: si es la misma (mismo viaje, mismo autor, mismos
 * datos y misma portada) es un reintento y devuelve lo guardado; si no, 409 `ID_CONFLICT`.
 */
async function replayOrConflict(
  deps: MediosDeps,
  existing: Video,
  profileId: string,
  tripId: string,
  input: VideoInput,
  poster: Uint8Array,
): Promise<VideoView> {
  const same =
    existing.tripId === tripId &&
    existing.uploadedBy === profileId &&
    existing.takenAt === input.takenAt &&
    existing.dayNumber === input.dayNumber &&
    existing.stopId === input.stopId &&
    existing.memoryId === input.memoryId &&
    existing.width === input.width &&
    existing.height === input.height &&
    (await storedEquals(deps, existing.posterKey, poster));
  if (!same) throw idConflict();
  return viewOf(deps, existing, profileId);
}

/** Borra las pendientes del viaje de más de 24 h (fila primero, luego su portada). Sin cron. */
async function dropStalePending(deps: MediosDeps, tripId: string): Promise<void> {
  const cutoff = new Date(deps.now().getTime() - PENDING_VIDEO_TTL_MS);
  for (const stale of await deps.videos.listStalePending(tripId, cutoff)) {
    await deps.videos.delete(stale.id);
    await deps.storage.delete(stale.posterKey);
  }
}

/**
 * Paso 1 de la subida de un vídeo: metadatos y portada. Deja la fila pendiente (`ready: false`);
 * el vídeo llega después por `uploadVideoFile`. Suben organizador, viajero y «Solo gastos». Con una
 * función, la portada se lee después de autorizar. R2 nunca dentro de una transacción: aquí no hay
 * ninguna; la portada se escribe antes bajo la clave de este intento y se borra si la fila no se
 * guarda. Al empezar se borran las pendientes del viaje de más de 24 h.
 */
export async function createVideo(
  deps: MediosDeps,
  profileId: string,
  tripId: string,
  input: VideoInput,
  source: ArrayBuffer | (() => Promise<ArrayBuffer>),
): Promise<VideoView> {
  checkCanUpload(await memberRole(deps.members, profileId, tripId));
  checkTakenAt(input.takenAt);
  if (input.memoryId !== null) await assertOwnMemory(deps, profileId, tripId, input.memoryId);
  const posterBytes = typeof source === "function" ? await source() : source;
  if (inspectJpegMetadata(new Uint8Array(posterBytes)) !== "none") throw hasMetadata();
  const poster = new Uint8Array(posterBytes);

  await dropStalePending(deps, tripId);
  const existing = await deps.videos.find(input.id);
  if (existing) return replayOrConflict(deps, existing, profileId, tripId, input, poster);
  await checkPlacementInTrip(deps, tripId, input);
  if (input.memoryId !== null) await assertMemoryAccepts(deps, tripId, input.memoryId, "video");

  const keys = videoKeys(tripId, input.id, deps.newId());
  const video: Video = {
    id: input.id,
    tripId,
    uploadedBy: profileId,
    memoryId: input.memoryId,
    ready: false,
    dayNumber: input.dayNumber,
    stopId: input.stopId,
    takenAt: input.takenAt,
    durationSeconds: 0,
    width: input.width,
    height: input.height,
    size: 0,
    storageKey: null,
    posterKey: keys.posterKey,
    createdAt: deps.now(),
  };
  let inserted: boolean;
  try {
    await deps.storage.put(keys.posterKey, posterBytes, {
      contentType: "image/jpeg",
      size: posterBytes.byteLength,
    });
    inserted = await deps.videos.insert(video);
  } catch (error) {
    await deps.storage.delete(keys.posterKey).catch(() => undefined);
    throw error;
  }
  if (inserted) return viewOf(deps, video, profileId);
  // La fila es de otra petición y apunta a su portada: la de aquí sobra.
  await deps.storage.delete(keys.posterKey).catch(() => undefined);
  const winner = await deps.videos.find(video.id);
  if (!winner) throw idConflict();
  return replayOrConflict(deps, winner, profileId, tripId, input, poster);
}

/**
 * Paso 2: el vídeo (el cuerpo de un PUT). Solo quien creó la fila pendiente (para el resto, 404:
 * una pendiente no existe); si ya está lista, 409. El vídeo se lee como MP4 o MOV (si no, 415), no
 * pasa de 30,5 s según `mvhd` (si no, 422) y se guarda sin `udta` ni `meta` (ubicación incluida),
 * quitados en sitio: los bytes están en memoria una sola vez. Se escribe en R2 antes de dejar la
 * fila lista y se borra si eso falla o si otra petición llegó antes.
 */
export async function uploadVideoFile(
  deps: MediosDeps,
  profileId: string,
  tripId: string,
  videoId: string,
  source: ArrayBuffer | (() => Promise<ArrayBuffer>),
): Promise<VideoView> {
  // El rol, antes de buscar el vídeo: «Solo ver» recibe 403 exista o no ese id.
  checkCanUpload(await memberRole(deps.members, profileId, tripId));
  const video = await deps.videos.find(videoId);
  if (!video || video.tripId !== tripId || video.uploadedBy !== profileId) throw notFound();
  if (video.ready) throw idConflict();
  const bytes = new Uint8Array(typeof source === "function" ? await source() : source);
  const info = inspectVideo(bytes);
  if (!info) throw unsupported();
  if (info.durationSeconds > VIDEO_DURATION_LIMIT_SECONDS) throw tooLong();
  stripVideoMetadata(bytes);

  const storageKey = videoKeys(tripId, videoId, deps.newId()).storageKey;
  const file = {
    storageKey,
    size: bytes.length,
    durationSeconds: Math.round(info.durationSeconds * 1000) / 1000,
  };
  let marked: boolean;
  try {
    await deps.storage.put(storageKey, bytes.buffer, {
      contentType: info.contentType,
      size: bytes.length,
    });
    marked = await deps.videos.markReady(videoId, file);
  } catch (error) {
    await deps.storage.delete(storageKey).catch(() => undefined);
    throw error;
  }
  if (!marked) {
    await deps.storage.delete(storageKey).catch(() => undefined);
    throw idConflict();
  }
  await warnIfStorageHigh(deps);
  return viewOf(deps, { ...video, ...file, ready: true }, profileId);
}

/**
 * El vídeo del viaje, con el permiso de lectura comprobado (404 si no). Una pendiente solo existe
 * para quien la subió (404 para el resto).
 */
async function loadVideo(deps: MediosDeps, profileId: string, tripId: string, videoId: string) {
  const role = await memberRole(deps.members, profileId, tripId);
  const video = await deps.videos.find(videoId);
  if (!video || video.tripId !== tripId) throw notFound();
  if (!video.ready && video.uploadedBy !== profileId) throw notFound();
  // Un vídeo de un recuerdo private ajeno no existe para esta persona.
  await assertMediaVisible(deps, profileId, video);
  return { role, video };
}

/**
 * Los vídeos del viaje, como `listPhotos`. Solo los listos: una pendiente no sale en ninguna lista,
 * tampoco a quien la está subiendo.
 */
export async function listVideos(
  deps: MediosDeps,
  profileId: string,
  tripId: string,
  options: { limit: number; cursor?: string },
): Promise<{ videos: VideoView[]; nextCursor: string | null }> {
  await memberRole(deps.members, profileId, tripId);
  const after = options.cursor === undefined ? null : decodeCursor(options.cursor);
  const [rows, names, memories] = await Promise.all([
    deps.videos.listPage(tripId, { after, limit: options.limit + 1 }),
    deps.members.namesOf(tripId),
    privateMemories(deps, tripId, profileId),
  ]);
  const page = mediaPage(rows, options.limit, memories.hidden);
  return {
    videos: page.items.map((v) => toView(v, profileId, names, memories.private)),
    nextCursor: page.nextCursor,
  };
}

/** Cambia día y parada, con los permisos y las reglas de `updatePhoto`. */
export async function updateVideo(
  deps: MediosDeps,
  profileId: string,
  tripId: string,
  videoId: string,
  placement: PhotoPlacement,
): Promise<VideoView> {
  const { role, video } = await loadVideo(deps, profileId, tripId, videoId);
  checkCanChange(role, profileId, video);
  await checkPlacementInTrip(deps, tripId, placement);
  const updated = await deps.videos.updatePlacement(video.id, placement);
  if (!updated) throw notFound();
  return viewOf(deps, updated, profileId);
}

export type VideoFile =
  | {
      kind: "file";
      id: string;
      body: ReadableStream;
      contentType: string;
      /** Tamaño del fichero entero. */
      size: number;
      /** El trozo servido (206), o `null` si es entero (200). */
      range: { offset: number; length: number } | null;
    }
  | { kind: "unsatisfiable"; size: number };

/**
 * El vídeo o su portada: los descarga cualquier miembro activo. Solo el vídeo (listo) admite `Range`
 * (`bytes=a-b`, `a-` o `-n`); la portada va siempre entera.
 */
export async function getVideoFile(
  deps: MediosDeps,
  profileId: string,
  tripId: string,
  videoId: string,
  variant: "video" | "poster",
  rangeHeader?: string,
): Promise<VideoFile> {
  const { video } = await loadVideo(deps, profileId, tripId, videoId);
  if (variant === "poster") {
    const stored = await deps.storage.get(video.posterKey);
    if (!stored) throw notFound();
    return {
      kind: "file",
      id: video.id,
      body: stored.body,
      contentType: stored.contentType,
      size: stored.size,
      range: null,
    };
  }
  // Hasta que llega el vídeo no hay nada que servir.
  if (!video.ready || video.storageKey === null) throw notFound();
  const wanted = parseByteRange(rangeHeader, video.size);
  if (wanted.kind === "unsatisfiable") return { kind: "unsatisfiable", size: video.size };
  const stored = await deps.storage.get(
    video.storageKey,
    wanted.kind === "range" ? { offset: wanted.offset, length: wanted.length } : undefined,
  );
  if (!stored) throw notFound();
  return {
    kind: "file",
    id: video.id,
    body: stored.body,
    contentType: stored.contentType,
    size: stored.size,
    range:
      wanted.kind === "range"
        ? (stored.range ?? { offset: wanted.offset, length: wanted.length })
        : null,
  };
}

/** Borra el vídeo (quien lo subió o el organizador): primero la fila, luego los ficheros. */
export async function deleteVideo(
  deps: MediosDeps,
  profileId: string,
  tripId: string,
  videoId: string,
): Promise<void> {
  const { role, video } = await loadVideo(deps, profileId, tripId, videoId);
  checkCanChange(role, profileId, video);
  await deps.videos.delete(video.id);
  if (video.storageKey !== null) await deps.storage.delete(video.storageKey);
  await deps.storage.delete(video.posterKey);
}
