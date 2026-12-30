import type { Draft } from "./api";

// Qué fotos del viaje tienen ya una copia en el plan: las difuminadas (`blurredCopies`) y las que el
// plan ya publicó y pasan de versión en versión (`tripCopies`). La original de una difuminada no se
// elige sin preguntar antes por sus personas.

export type BlurredCopy = NonNullable<Draft["blurredCopies"]>[number];

/** La foto del viaje de la que sale `mediaId`; el propio `mediaId` si no es una copia. */
export const originalOf = (draft: Draft, mediaId: string): string =>
  draft.blurredCopies?.find((copy) => copy.mediaId === mediaId)?.blurredFrom ??
  draft.tripCopies?.find((copy) => copy.mediaId === mediaId)?.sourceMediaId ??
  mediaId;

/** Las copias difuminadas de la foto del viaje `mediaId`. */
export const copiesOf = (draft: Draft, mediaId: string): string[] =>
  (draft.blurredCopies ?? [])
    .filter((copy) => copy.blurredFrom === mediaId)
    .map((copy) => copy.mediaId);

/** `mediaId` es la misma foto que `of`: ella, su original o una copia de cualquiera de las dos. */
export function samePhoto(draft: Draft, mediaId: string, of: string): boolean {
  return originalOf(draft, mediaId) === originalOf(draft, of);
}

/** `mediaId` es una copia difuminada (ya no se publica «tal cual»). */
export const isBlurredCopy = (draft: Draft, mediaId: string): boolean =>
  (draft.blurredCopies ?? []).some((copy) => copy.mediaId === mediaId);

/** `mediaId` es un medio del plan (difuminado o ya publicado), no uno del viaje. */
export const isPlanCopy = (draft: Draft, mediaId: string): boolean =>
  isBlurredCopy(draft, mediaId) ||
  (draft.tripCopies ?? []).some((copy) => copy.mediaId === mediaId);

/**
 * La copia que el plan ya publicó de la foto del viaje `mediaId`, si la hay: se elige ella y no la
 * del viaje, así no hace falta el viaje para volver a publicarla.
 */
export const publishedCopyOf = (draft: Draft, mediaId: string): string | undefined =>
  draft.tripCopies?.find((copy) => copy.sourceMediaId === mediaId)?.mediaId;

/** Cómo se elige `mediaId`: del plan si es una copia suya; si no, del viaje. */
export const sourceOf = (draft: Draft, mediaId: string) =>
  isPlanCopy(draft, mediaId)
    ? { kind: "plan" as const, mediaId }
    : { kind: "trip" as const, mediaId };

/**
 * La original de una foto difuminada (o una copia sin difuminar de ella) elegida sin permiso en
 * `selection`: lo que la API rechaza con `PLAN_ORIGINAL_BLURRED`. Devuelve la foto del viaje.
 */
export function exposedOriginal(
  draft: Draft,
  item: Pick<Draft["selection"][number], "source" | "people">,
): string | null {
  if (item.people === "permission" || isBlurredCopy(draft, item.source.mediaId)) return null;
  const original = originalOf(draft, item.source.mediaId);
  return copiesOf(draft, original).length > 0 ? original : null;
}

/**
 * De dónde sale la tesela de la foto del viaje `mediaId` cuando no hay nada elegido: su difuminada
 * más reciente (la original no se ofrece aparte), la copia que el plan ya publicó o la del viaje.
 */
export const tileSourceOf = (draft: Draft, mediaId: string) => {
  const copy = copiesOf(draft, mediaId).at(-1) ?? publishedCopyOf(draft, mediaId);
  return copy === undefined ? sourceOf(draft, mediaId) : { kind: "plan" as const, mediaId: copy };
};
