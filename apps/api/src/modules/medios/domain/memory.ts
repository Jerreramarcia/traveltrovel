/** `group`: lo ve todo el viaje; `private`: solo su autor. */
export type MemoryVisibility = "group" | "private";

/**
 * Un recuerdo del diario del viaje: nota opcional, día y parada (opcional), del grupo o privado.
 * Sus fotos y su vídeo apuntan a él con `memoryId`.
 */
export type Memory = {
  id: string;
  tripId: string;
  /** `null` si borró su cuenta. */
  authorProfileId: string | null;
  note: string | null;
  dayNumber: number;
  stopId: string | null;
  visibility: MemoryVisibility;
  createdAt: Date;
  updatedAt: Date;
};

/** Lo que se puede cambiar de un recuerdo. */
export type MemoryChanges = Partial<Pick<Memory, "note" | "dayNumber" | "stopId" | "visibility">>;

/** ¿Lo ve esa persona? Los privados, solo su autor. */
export const memoryVisibleTo = (memory: Memory, profileId: string): boolean =>
  memory.visibility === "group" || memory.authorProfileId === profileId;
