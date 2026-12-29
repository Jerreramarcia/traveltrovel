import type { Draft } from "./api";

// Qué fotos del viaje tienen ya una copia difuminada: lo dice el borrador (`blurredCopies`). La
// original de una de ellas no se elige sin preguntar antes por sus personas.

export type BlurredCopy = NonNullable<Draft["blurredCopies"]>[number];

/** La foto del viaje de la que sale `mediaId`; el propio `mediaId` si no es una copia. */
export const originalOf = (draft: Draft, mediaId: string): string =>
  draft.blurredCopies?.find((copy) => copy.mediaId === mediaId)?.blurredFrom ?? mediaId;

export const copiesOf = (draft: Draft, mediaId: string): string[] =>
  (draft.blurredCopies ?? [])
    .filter((copy) => copy.blurredFrom === mediaId)
    .map((copy) => copy.mediaId);

/** `mediaId` es la misma foto que `of`: ella, su original o una copia de cualquiera de las dos. */
export function samePhoto(draft: Draft, mediaId: string, of: string): boolean {
  return originalOf(draft, mediaId) === originalOf(draft, of);
}
