import { TRIP_MAX_PHOTOS } from "@app/contracts";
import { daysBetween, DomainError, inspectJpegMetadata } from "@app/shared";
import type { FileStorage } from "../../../platform/file-storage.js";
import type { ErrorReporter } from "../../../platform/observability.js";
import {
  checkPlacement,
  checkTakenAt,
  isValidTakenAt,
  photoKeys,
  type Photo,
  type PhotoPlacement,
} from "../domain/photo.js";
import type { PhotoCursor, PhotoRepository } from "./photo-repository.js";
import type { VideoRepository } from "./video-repository.js";
import type { MemoryRepository } from "./memory-repository.js";
import type { PlanMediaRepository } from "./plan-media-repository.js";
import {
  assertMediaVisible,
  assertMemoryAccepts,
  assertOwnMemory,
  hiddenMemoryIds,
} from "./memory-access.js";
import { warnIfStorageHigh } from "./storage-warning.js";
import {
  checkCanChange,
  checkCanUpload,
  FORMER_MEMBER,
  memberRole,
  type TripMembers,
} from "./trip-members.js";

export type MediosDeps = {
  repo: PhotoRepository;
  videos: VideoRepository;
  memories: MemoryRepository;
  planMedia: PlanMediaRepository;
  members: TripMembers;
  storage: FileStorage;
  /** Para el aviso de espacio (Sentry y registros). */
  errorReporter: ErrorReporter;
  newId(): string;
  now(): Date;
};

/** Lo que llega al subir, además de los ficheros. El id (UUID v7) lo elige la app. */
export type PhotoInput = PhotoPlacement & {
  id: string;
  /** Recuerdo del diario al que se sube (de quien sube y del mismo viaje), o `null`. */
  memoryId: string | null;
  takenAt: string | null;
  width: number;
  height: number;
};

/** La grande y la miniatura, ya leídas y comprobadas (tamaño y tipo real) por `readUpload`. */
export type PhotoFiles = { image: ArrayBuffer; thumb: ArrayBuffer };

/** Una foto lista para la respuesta: sin claves de almacenamiento ni ids de cuenta. */
export type PhotoView = PhotoPlacement & {
  id: string;
  tripId: string;
  takenAt: string | null;
  width: number;
  height: number;
  /** `null`: la subió alguien que ya no está (borró su cuenta). */
  uploadedBy: { name: string } | null;
  mine: boolean;
  createdAt: Date;
};

const notFound = () => new DomainError("NOT_FOUND", "No encontrado", 404);
const invalid = () => new DomainError("INVALID_REQUEST", "Petición no válida", 400);
/** Sin detalles: no se dice nada del registro que ya tiene ese id. */
const idConflict = () => new DomainError("ID_CONFLICT", "Ese id ya está en uso", 409);
const tooMany = () =>
  new DomainError(
    "TOO_MANY_PHOTOS",
    `Un viaje tiene como mucho ${String(TRIP_MAX_PHOTOS)} fotos`,
    422,
  );
const hasMetadata = () =>
  new DomainError("PHOTO_HAS_METADATA", "La foto lleva metadatos: hay que quitarlos antes", 422);

export function toView(p: Photo, profileId: string, names: Map<string, string>): PhotoView {
  return {
    id: p.id,
    tripId: p.tripId,
    dayNumber: p.dayNumber,
    stopId: p.stopId,
    takenAt: p.takenAt,
    width: p.width,
    height: p.height,
    uploadedBy: p.uploadedBy === null ? null : { name: names.get(p.uploadedBy) ?? FORMER_MEMBER },
    mine: p.uploadedBy === profileId,
    createdAt: p.createdAt,
  };
}

async function viewOf(deps: MediosDeps, p: Photo, profileId: string): Promise<PhotoView> {
  return toView(p, profileId, await deps.members.namesOf(p.tripId));
}

/** La colocación contra el viaje tal como está ahora (400 si no encaja). */
export async function checkPlacementInTrip(
  deps: MediosDeps,
  tripId: string,
  placement: PhotoPlacement,
) {
  const plan = await deps.members.planOf(tripId);
  if (!plan) throw notFound();
  checkPlacement(placement, {
    days: daysBetween(plan.startDate, plan.endDate) + 1,
    stopIds: new Set(plan.stopIds),
  });
}

// --- Cursor de la lista: la última foto de la página, opaco para la app. ---

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function encodeCursor(c: PhotoCursor): string {
  return btoa(JSON.stringify([c.takenAt, c.id]))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

function decodeCursor(cursor: string): PhotoCursor {
  let parsed: unknown;
  try {
    parsed = JSON.parse(atob(cursor.replaceAll("-", "+").replaceAll("_", "/")));
  } catch {
    throw invalid();
  }
  if (!Array.isArray(parsed) || parsed.length !== 2) throw invalid();
  const [takenAt, id] = parsed as unknown[];
  if (typeof id !== "string" || !UUID.test(id)) throw invalid();
  if (takenAt !== null && (typeof takenAt !== "string" || !isValidTakenAt(takenAt))) {
    throw invalid();
  }
  return { takenAt, id };
}

/** Las fotos del viaje por `takenAt` (las sin fecha al final) y luego id, de `limit` en `limit`. */
export async function listPhotos(
  deps: MediosDeps,
  profileId: string,
  tripId: string,
  options: { limit: number; cursor?: string },
): Promise<{ photos: PhotoView[]; nextCursor: string | null }> {
  await memberRole(deps.members, profileId, tripId);
  const after = options.cursor === undefined ? null : decodeCursor(options.cursor);
  const [page, names, hidden] = await Promise.all([
    deps.repo.listPage(tripId, { after, limit: options.limit + 1 }),
    deps.members.namesOf(tripId),
    hiddenMemoryIds(deps, tripId, profileId),
  ]);
  const photos = page.slice(0, options.limit);
  const last = photos[photos.length - 1];
  return {
    // Los de un recuerdo private ajeno no existen para esta persona; el cursor sigue al último de
    // la página sin filtrar, así que una página puede traer menos de `limit`.
    photos: photos
      .filter((p) => p.memoryId === null || !hidden.has(p.memoryId))
      .map((p) => toView(p, profileId, names)),
    nextCursor:
      page.length > options.limit && last
        ? encodeCursor({ takenAt: last.takenAt, id: last.id })
        : null,
  };
}

const sameBytes = (a: Uint8Array, b: Uint8Array) =>
  a.length === b.length && a.every((byte, i) => byte === b[i]);

async function storedEquals(deps: MediosDeps, key: string, bytes: ArrayBuffer): Promise<boolean> {
  const stored = await deps.storage.get(key);
  if (!stored) return false;
  const got = new Uint8Array(await new Response(stored.body).arrayBuffer());
  return sameBytes(got, new Uint8Array(bytes));
}

/**
 * Una subida con un id que ya existe: si es la misma (mismo viaje, mismo autor, mismos datos y
 * mismos bytes) es un reintento y devuelve lo guardado; si no, 409 `ID_CONFLICT`.
 */
async function replayOrConflict(
  deps: MediosDeps,
  existing: Photo,
  profileId: string,
  tripId: string,
  input: PhotoInput,
  files: PhotoFiles,
): Promise<PhotoView> {
  const same =
    existing.tripId === tripId &&
    existing.uploadedBy === profileId &&
    existing.takenAt === input.takenAt &&
    existing.dayNumber === input.dayNumber &&
    existing.stopId === input.stopId &&
    existing.memoryId === input.memoryId &&
    existing.width === input.width &&
    existing.height === input.height &&
    existing.size === files.image.byteLength &&
    (await storedEquals(deps, existing.storageKey, files.image)) &&
    (await storedEquals(deps, existing.thumbKey, files.thumb));
  if (!same) throw idConflict();
  return viewOf(deps, existing, profileId);
}

/**
 * Exif o XMP (APP1) o IPTC (APP13) en la foto o en la miniatura: 422. Lo que no se puede recorrer se
 * trata como si llevara metadatos: nunca se guarda.
 */
function checkNoMetadata(files: PhotoFiles): void {
  for (const bytes of [files.image, files.thumb]) {
    if (inspectJpegMetadata(new Uint8Array(bytes)) !== "none") throw hasMetadata();
  }
}

/**
 * Sube una foto (grande y miniatura). Suben organizador, viajero y «Solo gastos». Con una función,
 * los ficheros se leen después de autorizar: sin permiso, 404 o 403 antes que 413 o 415.
 *
 * R2 nunca dentro de la transacción: los ficheros se escriben antes, bajo claves de este intento,
 * y se borran si la transacción falla o si otra petición guardó ese id antes (la fila que gana
 * apunta siempre a sus propios bytes). Dentro, un cerrojo por viaje y la cuenta de sus fotos: dos
 * subidas a la vez no pasan del tope.
 */
export async function uploadPhoto(
  deps: MediosDeps,
  profileId: string,
  tripId: string,
  input: PhotoInput,
  source: PhotoFiles | (() => Promise<PhotoFiles>),
): Promise<PhotoView> {
  checkCanUpload(await memberRole(deps.members, profileId, tripId));
  checkTakenAt(input.takenAt);
  if (input.memoryId !== null) await assertOwnMemory(deps, profileId, tripId, input.memoryId);
  const files = typeof source === "function" ? await source() : source;
  checkNoMetadata(files);

  const existing = await deps.repo.find(input.id);
  if (existing) return replayOrConflict(deps, existing, profileId, tripId, input, files);
  await checkPlacementInTrip(deps, tripId, input);
  if (input.memoryId !== null) await assertMemoryAccepts(deps, tripId, input.memoryId, "photo");
  if ((await deps.repo.countInTrip(tripId)) >= TRIP_MAX_PHOTOS) throw tooMany();

  const keys = photoKeys(tripId, input.id, deps.newId());
  const photo: Photo = {
    id: input.id,
    tripId,
    uploadedBy: profileId,
    dayNumber: input.dayNumber,
    stopId: input.stopId,
    memoryId: input.memoryId,
    takenAt: input.takenAt,
    ...keys,
    width: input.width,
    height: input.height,
    size: files.image.byteLength,
    createdAt: deps.now(),
  };
  const discard = async () => {
    await deps.storage.delete(keys.storageKey);
    await deps.storage.delete(keys.thumbKey);
  };
  let outcome: { inserted: true } | { inserted: false; existing: Photo | null };
  try {
    await deps.storage.put(keys.storageKey, files.image, {
      contentType: "image/jpeg",
      size: files.image.byteLength,
    });
    await deps.storage.put(keys.thumbKey, files.thumb, {
      contentType: "image/jpeg",
      size: files.thumb.byteLength,
    });
    outcome = await deps.repo.withTransaction(async (tx) => {
      if ((await tx.countInTrip(tripId, { lock: true })) >= TRIP_MAX_PHOTOS) throw tooMany();
      if (await tx.insert(photo)) return { inserted: true as const };
      // Otra petición guardó ese id entre la comprobación y la escritura.
      return { inserted: false as const, existing: await tx.find(photo.id) };
    });
  } catch (error) {
    await discard().catch(() => undefined);
    throw error;
  }
  if (outcome.inserted) {
    await warnIfStorageHigh(deps);
    return viewOf(deps, photo, profileId);
  }
  // La fila es de otra petición y apunta a sus claves: lo subido aquí sobra. Si no se puede borrar,
  // la respuesta no cambia (lo guardado es de la otra petición).
  await discard().catch(() => undefined);
  if (!outcome.existing) throw idConflict();
  return replayOrConflict(deps, outcome.existing, profileId, tripId, input, files);
}

/** La foto del viaje, con el permiso de lectura comprobado (404 si no). */
async function loadPhoto(deps: MediosDeps, profileId: string, tripId: string, photoId: string) {
  const role = await memberRole(deps.members, profileId, tripId);
  const photo = await deps.repo.find(photoId);
  if (!photo || photo.tripId !== tripId) throw notFound();
  // Una foto de un recuerdo private ajeno no existe para esta persona.
  await assertMediaVisible(deps, profileId, photo);
  return { role, photo };
}

/** Los bytes de la grande o de la miniatura: las descarga cualquier miembro activo. */
export async function getPhotoFile(
  deps: MediosDeps,
  profileId: string,
  tripId: string,
  photoId: string,
  variant: "image" | "thumb",
): Promise<{ id: string; body: ReadableStream; size: number }> {
  const { photo } = await loadPhoto(deps, profileId, tripId, photoId);
  const stored = await deps.storage.get(variant === "image" ? photo.storageKey : photo.thumbKey);
  if (!stored) throw notFound();
  return { id: photo.id, body: stored.body, size: stored.size };
}

/** Cambia día y parada: quien la subió o el organizador; la colocación, contra el viaje de hoy. */
export async function updatePhoto(
  deps: MediosDeps,
  profileId: string,
  tripId: string,
  photoId: string,
  placement: PhotoPlacement,
): Promise<PhotoView> {
  const { role, photo } = await loadPhoto(deps, profileId, tripId, photoId);
  checkCanChange(role, profileId, photo);
  await checkPlacementInTrip(deps, tripId, placement);
  const updated = await deps.repo.updatePlacement(photo.id, placement);
  if (!updated) throw notFound();
  return viewOf(deps, updated, profileId);
}

/** Borra la foto (quien la subió o el organizador): primero la fila, luego los ficheros. */
export async function deletePhoto(
  deps: MediosDeps,
  profileId: string,
  tripId: string,
  photoId: string,
): Promise<void> {
  const { role, photo } = await loadPhoto(deps, profileId, tripId, photoId);
  checkCanChange(role, profileId, photo);
  await deps.repo.delete(photo.id);
  await deps.storage.delete(photo.storageKey);
  await deps.storage.delete(photo.thumbKey);
}
