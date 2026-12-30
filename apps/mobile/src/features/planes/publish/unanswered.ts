import { type UploadEntry, useUploads } from "../../medios";
import type { Draft } from "./api";
import { originalOf } from "./blurredCopies";

/**
 * Lo que se subió desde la galería al publicar y aún no tiene respuesta: ya está en el álbum del
 * viaje, pero no en el borrador. Las de paradas que se han quitado del plan no cuentan: no hay
 * pantalla donde responder.
 */
export function unanswered(draft: Draft, entries: UploadEntry[]): UploadEntry[] {
  const chosen = new Set(draft.selection.map((item) => originalOf(draft, item.source.mediaId)));
  const sources = draft.itinerary.flatMap((day) => day.stops).map((stop) => stop.sourceStopId);
  // Un borrador antiguo no dice de qué parada del viaje sale cada una: entonces cuentan todas.
  const unknown = sources.some((source) => source === null || source === undefined);
  return entries.filter(
    (entry) =>
      entry.status === "done" &&
      !chosen.has(entry.id) &&
      (entry.target.kind === "tripPhoto" || entry.target.kind === "tripVideo") &&
      (unknown || sources.includes(entry.target.stopId ?? undefined)),
  );
}

/** Para «Te falta» antes de enviar a revisión: lo subido que sigue sin responder. */
export function useUnansweredUploads(draft: Draft): UploadEntry[] {
  return unanswered(draft, useUploads({ planId: draft.planId }).items);
}
