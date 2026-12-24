import { DomainError } from "@app/shared";
import { inspectJpegMetadata } from "@app/shared";
import { inspectVideo, stripVideoMetadata } from "../../../platform/video.js";
import {
  parseByteRange,
  STORAGE_WARN_BYTES,
  VIDEO_DURATION_LIMIT_SECONDS,
  videoKeys,
  type Video,
} from "../domain/video.js";
import { checkTakenAt, type PhotoPlacement } from "../domain/photo.js";
import { checkPlacementInTrip, type MediosDeps } from "./photo-use-cases.js";
import { checkCanChange, checkCanUpload, FORMER_MEMBER, memberRole } from "./trip-members.js";

/** Lo que llega al subir, además de los ficheros. El id (UUID v7) lo elige la app. */
export type VideoInput = PhotoPlacement & {
  id: string;
  /** Hasta que existan los recuerdos (tarea 4), siempre `null`: otro valor da 400. */
  memoryId: string | null;
  takenAt: string | null;
  width: number;
  height: number;
};

/** El vídeo y su portada, ya leídos y comprobados (tamaño y tipo real) por `readUpload`. */
export type VideoFiles = { video: ArrayBuffer; poster: ArrayBuffer };

/** Un vídeo listo para la respuesta: sin claves de almacenamiento ni ids de cuenta. */
export type VideoView = PhotoPlacement & {
  id: string;
  tripId: string;
  memoryId: string | null;
  takenAt: string | null;
  durationSeconds: number;
  width: number;
  height: number;
  /** `null`: lo subió alguien que ya no está (borró su cuenta). */
  uploadedBy: { name: string } | null;
  mine: boolean;
  createdAt: Date;
};

const notFound = () => new DomainError("NOT_FOUND", "No encontrado", 404);
const invalid = () => new DomainError("INVALID_REQUEST", "Petición no válida", 400);
/** Sin detalles: no se dice nada del registro que ya tiene ese id. */
const idConflict = () => new DomainError("ID_CONFLICT", "Ese id ya está en uso", 409);
const unsupported = () =>
  new DomainError("UNSUPPORTED_FILE_TYPE", "Tipo de fichero no admitido", 415);
const tooLong = () => new DomainError("VIDEO_TOO_LONG", "El vídeo dura más de 30 segundos", 422);
const hasMetadata = () =>
  new DomainError("PHOTO_HAS_METADATA", "La portada lleva metadatos: hay que quitarlos antes", 422);

function toView(v: Video, profileId: string, names: Map<string, string>): VideoView {
  return {
    id: v.id,
    tripId: v.tripId,
    memoryId: v.memoryId,
    dayNumber: v.dayNumber,
    stopId: v.stopId,
    takenAt: v.takenAt,
    durationSeconds: v.durationSeconds,
    width: v.width,
    height: v.height,
    uploadedBy: v.uploadedBy === null ? null : { name: names.get(v.uploadedBy) ?? FORMER_MEMBER },
    mine: v.uploadedBy === profileId,
    createdAt: v.createdAt,
  };
}

async function viewOf(deps: MediosDeps, v: Video, profileId: string): Promise<VideoView> {
  return toView(v, profileId, await deps.members.namesOf(v.tripId));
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

type Prepared = { video: Uint8Array; poster: Uint8Array; contentType: string; seconds: number };

/**
 * El vídeo se lee como MP4 o MOV (si no, 415), no pasa de 30,5 s según `mvhd` (si no, 422) y
 * se guarda sin `udta` ni `meta` (ubicación incluida). La portada, JPEG sin metadatos.
 */
function prepare(files: VideoFiles): Prepared {
  if (inspectJpegMetadata(new Uint8Array(files.poster)) !== "none") throw hasMetadata();
  const info = inspectVideo(new Uint8Array(files.video));
  if (!info) throw unsupported();
  if (info.durationSeconds > VIDEO_DURATION_LIMIT_SECONDS) throw tooLong();
  return {
    video: stripVideoMetadata(new Uint8Array(files.video)),
    poster: new Uint8Array(files.poster),
    contentType: info.contentType,
    seconds: Math.round(info.durationSeconds * 1000) / 1000,
  };
}

/**
 * Una subida con un id que ya existe: si es la misma (mismo viaje, mismo autor, mismos datos y
 * mismos bytes) es un reintento y devuelve lo guardado; si no, 409 `ID_CONFLICT`.
 */
async function replayOrConflict(
  deps: MediosDeps,
  existing: Video,
  profileId: string,
  tripId: string,
  input: VideoInput,
  prepared: Prepared,
): Promise<VideoView> {
  const same =
    existing.tripId === tripId &&
    existing.uploadedBy === profileId &&
    existing.takenAt === input.takenAt &&
    existing.dayNumber === input.dayNumber &&
    existing.stopId === input.stopId &&
    existing.width === input.width &&
    existing.height === input.height &&
    existing.durationSeconds === prepared.seconds &&
    existing.size === prepared.video.length &&
    (await storedEquals(deps, existing.storageKey, prepared.video)) &&
    (await storedEquals(deps, existing.posterKey, prepared.poster));
  if (!same) throw idConflict();
  return viewOf(deps, existing, profileId);
}

/**
 * Aviso (registros y Sentry) si lo guardado en `medios` pasa de `STORAGE_WARN_BYTES`: suma de los
 * tamaños de las tablas, sin listar R2. Una vez por subida; nunca rompe la subida.
 */
async function warnIfStorageHigh(deps: MediosDeps): Promise<void> {
  try {
    const total = (await deps.repo.totalBytes()) + (await deps.videos.totalBytes());
    if (total > STORAGE_WARN_BYTES) {
      deps.errorReporter.capture(
        new Error(
          `medios: ${String(total)} bytes guardados, por encima de ${String(STORAGE_WARN_BYTES)}`,
        ),
        { totalBytes: total, limit: STORAGE_WARN_BYTES },
      );
    }
  } catch {
    // El aviso es un extra: la subida ya está hecha.
  }
}

/**
 * Sube un vídeo (con su portada). Suben organizador, viajero y «Solo gastos». Con una función, los
 * ficheros se leen después de autorizar. R2 nunca dentro de una transacción: aquí no hay ninguna;
 * los ficheros se escriben antes bajo claves de este intento y se borran si la fila no se guarda.
 */
export async function uploadVideo(
  deps: MediosDeps,
  profileId: string,
  tripId: string,
  input: VideoInput,
  source: VideoFiles | (() => Promise<VideoFiles>),
): Promise<VideoView> {
  checkCanUpload(await memberRole(deps.members, profileId, tripId));
  checkTakenAt(input.takenAt);
  if (input.memoryId !== null) throw invalid();
  const prepared = prepare(typeof source === "function" ? await source() : source);

  const existing = await deps.videos.find(input.id);
  if (existing) return replayOrConflict(deps, existing, profileId, tripId, input, prepared);
  await checkPlacementInTrip(deps, tripId, input);

  const keys = videoKeys(tripId, input.id, deps.newId());
  const video: Video = {
    id: input.id,
    tripId,
    uploadedBy: profileId,
    memoryId: null,
    dayNumber: input.dayNumber,
    stopId: input.stopId,
    takenAt: input.takenAt,
    durationSeconds: prepared.seconds,
    width: input.width,
    height: input.height,
    size: prepared.video.length,
    ...keys,
    createdAt: deps.now(),
  };
  const discard = async () => {
    await deps.storage.delete(keys.storageKey);
    await deps.storage.delete(keys.posterKey);
  };
  let inserted: boolean;
  try {
    await deps.storage.put(keys.storageKey, prepared.video.buffer as ArrayBuffer, {
      contentType: prepared.contentType,
      size: prepared.video.length,
    });
    await deps.storage.put(keys.posterKey, prepared.poster.buffer as ArrayBuffer, {
      contentType: "image/jpeg",
      size: prepared.poster.length,
    });
    inserted = await deps.videos.insert(video);
  } catch (error) {
    await discard().catch(() => undefined);
    throw error;
  }
  if (inserted) {
    await warnIfStorageHigh(deps);
    return viewOf(deps, video, profileId);
  }
  // La fila es de otra petición y apunta a sus claves: lo subido aquí sobra.
  await discard().catch(() => undefined);
  const winner = await deps.videos.find(video.id);
  if (!winner) throw idConflict();
  return replayOrConflict(deps, winner, profileId, tripId, input, prepared);
}

/** El vídeo del viaje, con el permiso de lectura comprobado (404 si no). */
async function loadVideo(deps: MediosDeps, profileId: string, tripId: string, videoId: string) {
  const role = await memberRole(deps.members, profileId, tripId);
  const video = await deps.videos.find(videoId);
  if (!video || video.tripId !== tripId) throw notFound();
  return { role, video };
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
 * El vídeo o su portada: los descarga cualquier miembro activo. Solo el vídeo admite `Range`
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
  await deps.storage.delete(video.storageKey);
  await deps.storage.delete(video.posterKey);
}
