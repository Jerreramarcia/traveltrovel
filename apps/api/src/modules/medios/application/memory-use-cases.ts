import { DomainError } from "@app/shared";
import { memoryVisibleTo, type Memory, type MemoryChanges } from "../domain/memory.js";
import { checkPlacementInTrip, type MediosDeps } from "./photo-use-cases.js";
import { FORMER_MEMBER, checkCanUpload, memberRole } from "./trip-members.js";

/** Lo que llega al crear un recuerdo. El id (UUID v7) lo elige la app. */
export type MemoryInput = {
  id: string;
  note: string | null;
  dayNumber: number;
  stopId: string | null;
  visibility: Memory["visibility"];
};

/** Un recuerdo listo para la respuesta: sin ids de cuenta. */
export type MemoryView = {
  id: string;
  tripId: string;
  note: string | null;
  dayNumber: number;
  stopId: string | null;
  visibility: Memory["visibility"];
  /** `null`: lo escribió alguien que ya no está (borró su cuenta). */
  author: { name: string } | null;
  mine: boolean;
  createdAt: Date;
};

const notFound = () => new DomainError("NOT_FOUND", "No encontrado", 404);
const forbidden = () => new DomainError("FORBIDDEN", "Sin permiso", 403);
/** Sin detalles: no se dice nada del registro que ya tiene ese id. */
const idConflict = () => new DomainError("ID_CONFLICT", "Ese id ya está en uso", 409);

export function toMemoryView(m: Memory, profileId: string, names: Map<string, string>): MemoryView {
  return {
    id: m.id,
    tripId: m.tripId,
    note: m.note,
    dayNumber: m.dayNumber,
    stopId: m.stopId,
    visibility: m.visibility,
    author:
      m.authorProfileId === null ? null : { name: names.get(m.authorProfileId) ?? FORMER_MEMBER },
    mine: m.authorProfileId === profileId,
    createdAt: m.createdAt,
  };
}

/** Una nota en blanco es «sin nota». El recorte lo hace el contrato; aquí se vuelve a hacer. */
const cleanNote = (note: string | null): string | null => {
  const trimmed = note?.trim() ?? "";
  return trimmed === "" ? null : trimmed;
};

async function viewOf(deps: MediosDeps, m: Memory, profileId: string): Promise<MemoryView> {
  return toMemoryView(m, profileId, await deps.members.namesOf(m.tripId));
}

/** ¿Es la misma petición repetida (mismo viaje, mismo autor, mismos datos)? */
const sameMemory = (m: Memory, profileId: string, tripId: string, input: MemoryInput) =>
  m.tripId === tripId &&
  m.authorProfileId === profileId &&
  m.note === cleanNote(input.note) &&
  m.dayNumber === input.dayNumber &&
  m.stopId === input.stopId &&
  m.visibility === input.visibility;

/**
 * Crea un recuerdo (organizador, viajero y «Solo gastos»). Con un id que ya existe: si es la misma
 * petición devuelve lo guardado; si no, 409 `ID_CONFLICT`. El día y la parada, del viaje.
 */
export async function createMemory(
  deps: MediosDeps,
  profileId: string,
  tripId: string,
  input: MemoryInput,
): Promise<MemoryView> {
  checkCanUpload(await memberRole(deps.members, profileId, tripId));
  const existing = await deps.memories.find(input.id);
  if (existing) {
    if (!sameMemory(existing, profileId, tripId, input)) throw idConflict();
    return viewOf(deps, existing, profileId);
  }
  await checkPlacementInTrip(deps, tripId, { dayNumber: input.dayNumber, stopId: input.stopId });
  const now = deps.now();
  const memory: Memory = {
    id: input.id,
    tripId,
    authorProfileId: profileId,
    note: cleanNote(input.note),
    dayNumber: input.dayNumber,
    stopId: input.stopId,
    visibility: input.visibility,
    createdAt: now,
    updatedAt: now,
  };
  if (!(await deps.memories.insert(memory))) {
    // Otra petición guardó ese id entre la comprobación y la escritura.
    const winner = await deps.memories.find(input.id);
    if (!winner || !sameMemory(winner, profileId, tripId, input)) throw idConflict();
    return viewOf(deps, winner, profileId);
  }
  return viewOf(deps, memory, profileId);
}

/** El recuerdo del viaje con el permiso de lectura comprobado: un `private` ajeno es 404. */
async function loadMemory(deps: MediosDeps, profileId: string, tripId: string, memoryId: string) {
  const role = await memberRole(deps.members, profileId, tripId);
  const memory = await deps.memories.find(memoryId);
  if (!memory || memory.tripId !== tripId || !memoryVisibleTo(memory, profileId)) {
    throw notFound();
  }
  return { role, memory };
}

/** Cambia nota, día, parada o visibilidad. Solo su autor; para otra persona, 403 (404 si es private). */
export async function updateMemory(
  deps: MediosDeps,
  profileId: string,
  tripId: string,
  memoryId: string,
  changes: Partial<Pick<MemoryInput, "note" | "dayNumber" | "stopId" | "visibility">>,
): Promise<MemoryView> {
  const { memory } = await loadMemory(deps, profileId, tripId, memoryId);
  if (memory.authorProfileId !== profileId) throw forbidden();
  const next: MemoryChanges = {};
  if (changes.note !== undefined) next.note = cleanNote(changes.note);
  if (changes.dayNumber !== undefined) next.dayNumber = changes.dayNumber;
  if (changes.stopId !== undefined) next.stopId = changes.stopId;
  if (changes.visibility !== undefined) next.visibility = changes.visibility;
  if (changes.dayNumber !== undefined || changes.stopId !== undefined) {
    await checkPlacementInTrip(deps, tripId, {
      dayNumber: next.dayNumber ?? memory.dayNumber,
      stopId: next.stopId === undefined ? memory.stopId : next.stopId,
    });
  }
  const updated = await deps.memories.update(memory.id, next, deps.now());
  if (!updated) throw notFound();
  return viewOf(deps, updated, profileId);
}

/**
 * Borra el recuerdo con sus fotos y vídeos (también los pendientes): su autor o, si es del grupo, el
 * organizador. Primero las filas y luego los ficheros: un fichero sin fila no se sirve nunca.
 */
export async function deleteMemory(
  deps: MediosDeps,
  profileId: string,
  tripId: string,
  memoryId: string,
): Promise<void> {
  const { role, memory } = await loadMemory(deps, profileId, tripId, memoryId);
  if (memory.authorProfileId !== profileId && role !== "organizer") throw forbidden();
  await removeMemoryWithMedia(deps, memory);
}

/**
 * Borra el recuerdo con sus fotos y vídeos (también los pendientes): primero las filas y luego los
 * ficheros. Sin comprobar permisos: lo usan el borrado de un recuerdo y el de una cuenta.
 */
export async function removeMemoryWithMedia(
  deps: Pick<MediosDeps, "repo" | "videos" | "memories" | "storage">,
  memory: Pick<Memory, "id" | "tripId">,
): Promise<void> {
  const [photos, videos] = await Promise.all([
    deps.repo.listAllInTrip(memory.tripId),
    deps.videos.listByTrip(memory.tripId),
  ]);
  const ownPhotos = photos.filter((p) => p.memoryId === memory.id);
  const ownVideos = videos.filter((v) => v.memoryId === memory.id);
  for (const p of ownPhotos) await deps.repo.delete(p.id);
  for (const v of ownVideos) await deps.videos.delete(v.id);
  await deps.memories.delete(memory.id);
  for (const p of ownPhotos) {
    await deps.storage.delete(p.storageKey);
    await deps.storage.delete(p.thumbKey);
  }
  for (const v of ownVideos) {
    if (v.storageKey !== null) await deps.storage.delete(v.storageKey);
    await deps.storage.delete(v.posterKey);
  }
}
