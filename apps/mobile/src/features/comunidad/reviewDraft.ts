import { useSyncExternalStore } from "react";
import { discardBlurFile } from "../medios";

// Las fotos de la reseña que se está escribiendo, por plan. Las comparten Valorar y el paso de
// difuminar (otra ruta), así que viven fuera de las dos pantallas. Solo en memoria: las de la
// galería ya van sin metadatos, pero no se guardan en el disco ni en la caché de consultas. Valorar
// las olvida al cerrarse.

export type DraftSource =
  /** Del álbum del viaje con el que se usó el plan: la API la copia. */
  | { kind: "trip"; tripId: string; photoId: string }
  /** De la galería, ya preparada sin metadatos (el recorrido de la fase 5). */
  | { kind: "gallery"; image: { uri: string; width: number; height: number }; thumb: string }
  /** La que ya tenía la reseña que se edita. */
  | { kind: "kept"; reviewId: string; mediaId: string };

export type DraftPhoto = {
  /** Su id: nombra la tesela y es el id de la subida (reintentar no la duplica). */
  key: string;
  /**
   * `asking`: elegida, a la espera de la pregunta de personas (no cuenta en las 6 ni se sube).
   * `blur`: hay que difuminarla antes de que entre. `ready`: entra en la reseña.
   */
  stage: "asking" | "blur" | "ready";
  source: DraftSource;
  /** La respuesta a «¿Sale alguien?»; `null` mientras no se ha respondido. */
  people: "none" | "permission" | "blurred" | null;
  /** La miniatura de la copia difuminada (un fichero del móvil), en vez de la de su origen. */
  preview: string | null;
  /** De un recuerdo «Solo tú». */
  private: boolean;
  /** Ya subida (la difuminada, o la de la galería al publicar): el id que le da la API. */
  uploaded: string | null;
  /**
   * La API dijo que ya no la tiene (`REVIEW_MEDIA_MISSING`) y no hay con qué volver a mandarla: hay
   * que quitarla o elegirla otra vez.
   */
  missing?: boolean;
};

const EMPTY: DraftPhoto[] = [];
const drafts = new Map<string, DraftPhoto[]>();
const listeners = new Set<() => void>();

const filesOf = (photo: DraftPhoto) => [
  ...(photo.source.kind === "gallery" ? [photo.source.image.uri, photo.source.thumb] : []),
  ...(photo.preview === null ? [] : [photo.preview]),
];

export function draftPhotos(planId: string): DraftPhoto[] {
  return drafts.get(planId) ?? EMPTY;
}

/** Cambia las fotos del borrador; los ficheros de las que salen se borran del móvil. */
export function setDraftPhotos(
  planId: string,
  next: DraftPhoto[] | ((photos: DraftPhoto[]) => DraftPhoto[]),
): void {
  const before = draftPhotos(planId);
  const value = typeof next === "function" ? next(before) : next;
  const kept = new Set(value.flatMap(filesOf));
  for (const file of before.flatMap(filesOf)) {
    if (!kept.has(file)) discardBlurFile(file);
  }
  if (value.length === 0) drafts.delete(planId);
  else drafts.set(planId, value);
  for (const listener of listeners) listener();
}

/** Pone las fotos de partida sin avisar a nadie: la pantalla que las pone aún no se ha pintado. */
export function seedDraftPhotos(planId: string, photos: DraftPhoto[]): void {
  if (photos.length === 0) drafts.delete(planId);
  else drafts.set(planId, photos);
}

export function clearDraftPhotos(planId: string): void {
  setDraftPhotos(planId, EMPTY);
}

/** Cambia una foto del borrador por su id (si sigue en él). */
export function updateDraftPhoto(
  planId: string,
  key: string,
  change: (photo: DraftPhoto) => DraftPhoto,
): void {
  setDraftPhotos(planId, (photos) =>
    photos.map((photo) => (photo.key === key ? change(photo) : photo)),
  );
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useDraftPhotos(planId: string): DraftPhoto[] {
  return useSyncExternalStore(
    subscribe,
    () => draftPhotos(planId),
    () => draftPhotos(planId),
  );
}
