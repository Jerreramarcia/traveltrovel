export type PlanMediaKind = "photo" | "video";
export type PlanPeople = "none" | "blurred" | "permission";

/**
 * Una foto o un vídeo de un plan en una versión: copia de un medio del viaje o foto difuminada
 * nueva. No cambia nunca una vez aprobada la versión.
 */
export type PlanMedia = {
  id: string;
  planId: string;
  version: number;
  stopId: string | null;
  kind: PlanMediaKind;
  storageKey: string;
  /** Miniatura de la foto o portada del vídeo. */
  thumbOrPosterKey: string;
  width: number;
  height: number;
  /** Solo los vídeos. */
  durationSeconds: number | null;
  size: number;
  position: number;
  /** Medio del viaje de donde salió; `null` en las fotos difuminadas nuevas. */
  sourceMediaId: string | null;
  /** Foto del viaje de la que sale una copia difuminada; no es una copia de ella. */
  blurredFrom: string | null;
  people: PlanPeople;
  createdAt: Date;
};

/** Prefijo de los ficheros de una versión de un plan. */
export const planVersionPrefix = (planId: string, version: number) =>
  `plans/${planId}/${String(version)}/`;

/** Prefijo de los ficheros de todas las versiones de un plan. */
export const planPrefix = (planId: string) => `plans/${planId}/`;

/** Claves de un medio de plan: el fichero y su miniatura o portada. */
export const planMediaKeys = (
  planId: string,
  version: number,
  mediaId: string,
  kind: PlanMediaKind,
) => {
  const base = `${planVersionPrefix(planId, version)}${mediaId}`;
  return {
    storageKey: base,
    thumbOrPosterKey: `${base}${kind === "video" ? "-poster" : "-thumb"}`,
  };
};
