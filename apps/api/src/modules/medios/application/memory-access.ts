import { DomainError } from "@app/shared";
import { memoryVisibleTo } from "../domain/memory.js";
import type { MemoryRepository } from "./memory-repository.js";

const notFound = () => new DomainError("NOT_FOUND", "No encontrado", 404);

/**
 * Los recuerdos `private` del viaje que no son de `profileId`: sus fotos y vídeos no existen para
 * esa persona (ni en listas, ni en el álbum, ni por su URL).
 */
export async function hiddenMemoryIds(
  deps: { memories: Pick<MemoryRepository, "listByTrip"> },
  tripId: string,
  profileId: string,
): Promise<Set<string>> {
  const all = await deps.memories.listByTrip(tripId);
  return new Set(all.filter((m) => !memoryVisibleTo(m, profileId)).map((m) => m.id));
}

/** 404 si el medio es de un recuerdo `private` ajeno. Sin recuerdo (o ya borrado), se ve. */
export async function assertMediaVisible(
  deps: { memories: Pick<MemoryRepository, "find"> },
  profileId: string,
  media: { memoryId: string | null },
): Promise<void> {
  if (media.memoryId === null) return;
  const memory = await deps.memories.find(media.memoryId);
  if (memory && !memoryVisibleTo(memory, profileId)) throw notFound();
}

/**
 * El recuerdo al que se sube un medio: del mismo viaje y de quien sube; si no, 404 (no se dice si
 * existe).
 */
export async function assertOwnMemory(
  deps: { memories: Pick<MemoryRepository, "find"> },
  profileId: string,
  tripId: string,
  memoryId: string,
): Promise<void> {
  const memory = await deps.memories.find(memoryId);
  if (!memory || memory.tripId !== tripId || memory.authorProfileId !== profileId) {
    throw notFound();
  }
}
