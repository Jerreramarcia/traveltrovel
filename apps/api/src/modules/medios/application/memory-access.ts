import { DomainError } from "@app/shared";
import { memoryVisibleTo } from "../domain/memory.js";
import type { MemoryRepository } from "./memory-repository.js";

const notFound = () => new DomainError("NOT_FOUND", "No encontrado", 404);

/**
 * Los recuerdos `private` del viaje. `hidden`: los que no son de `profileId`, cuyas fotos y vídeos
 * no existen para esa persona (ni en listas, ni en el álbum, ni por su URL). `private`: todos; lo
 * que se ve de ellos es propio y sale marcado.
 */
export async function privateMemories(
  deps: { memories: Pick<MemoryRepository, "listByTrip"> },
  tripId: string,
  profileId: string,
): Promise<{ private: Set<string>; hidden: Set<string> }> {
  const all = (await deps.memories.listByTrip(tripId)).filter((m) => m.visibility === "private");
  return {
    private: new Set(all.map((m) => m.id)),
    hidden: new Set(all.filter((m) => !memoryVisibleTo(m, profileId)).map((m) => m.id)),
  };
}

/** Si el medio es de un recuerdo `private` (para la marca de una sola foto o vídeo). */
export async function isPrivateMedia(
  deps: { memories: Pick<MemoryRepository, "find"> },
  media: { memoryId: string | null },
): Promise<boolean> {
  if (media.memoryId === null) return false;
  return (await deps.memories.find(media.memoryId))?.visibility === "private";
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

/**
 * Un recuerdo lleva una o varias fotos O un solo vídeo: subir un vídeo a uno que ya tiene fotos o
 * vídeo, o una foto a uno que ya tiene vídeo, da 409 `ID_CONFLICT`. Los vídeos pendientes cuentan.
 */
export async function assertMemoryAccepts(
  deps: {
    repo: { listAllInTrip(tripId: string): Promise<{ memoryId: string | null }[]> };
    videos: { listByTrip(tripId: string): Promise<{ memoryId: string | null }[]> };
  },
  tripId: string,
  memoryId: string,
  kind: "photo" | "video",
): Promise<void> {
  const hasVideo = (await deps.videos.listByTrip(tripId)).some((v) => v.memoryId === memoryId);
  const hasPhoto =
    kind === "video" &&
    !hasVideo &&
    (await deps.repo.listAllInTrip(tripId)).some((p) => p.memoryId === memoryId);
  if (hasVideo || hasPhoto) {
    throw new DomainError("ID_CONFLICT", "Ese recuerdo ya tiene otro tipo de medio", 409);
  }
}
