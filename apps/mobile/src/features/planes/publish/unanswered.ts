import type { StopMedia, UploadEntry } from "../../medios";
import type { Trip } from "../../viajes";
import { tripStopOf } from "./album";
import type { Draft } from "./api";
import { originalOf } from "./blurredCopies";

/**
 * La parada del borrador donde se ven las subidas de cada parada del viaje, por id de esta. Lo de
 * una parada que no sale aquí (quitada del plan, o sin viaje) no tiene pantalla donde resolverse.
 */
export function answerableStops(draft: Draft, trip: Trip | null): Map<string, string> {
  if (trip === null) return new Map();
  return new Map(
    draft.itinerary
      .flatMap((day) => day.stops)
      .flatMap((stop): [string, string][] => {
        const place = tripStopOf(draft, trip, stop.id);
        return place?.stopId ? [[place.stopId, stop.id]] : [];
      }),
  );
}

/** La parada del viaje de una foto o vídeo subidos (o subiéndose) al publicar. */
export const uploadStopOf = (entry: UploadEntry): string | null =>
  entry.target.kind === "tripPhoto" || entry.target.kind === "tripVideo"
    ? entry.target.stopId
    : null;

/**
 * Lo que se subió desde la galería al publicar y aún no tiene respuesta: ya está en el álbum del
 * viaje, pero no en el borrador. Solo lo que se puede responder en alguna parada del plan.
 */
export function unanswered(draft: Draft, trip: Trip | null, entries: UploadEntry[]): UploadEntry[] {
  const chosen = new Set(draft.selection.map((item) => originalOf(draft, item.source.mediaId)));
  const stops = answerableStops(draft, trip);
  return entries.filter(
    (entry) =>
      entry.status === "done" && !chosen.has(entry.id) && stops.has(uploadStopOf(entry) ?? ""),
  );
}

/** Las fotos y vídeos del viaje que van en un recuerdo «Solo tú». */
export const privateIdsOf = (stops: StopMedia[]): Set<string> =>
  new Set(
    stops
      .flatMap((stop) => [...stop.photos, ...stop.videos])
      .filter((media) => media.private)
      .map((media) => media.id),
  );

/**
 * Lo elegido del viaje que es de «Solo tú» y no se ha confirmado: lo de los borradores guardados
 * antes de la 6c, cuando «Elegir todas» también lo marcaba. Las copias del plan ya se publicaron.
 */
export const unconfirmedSecrets = (draft: Draft, stops: StopMedia[]): Draft["selection"] => {
  const secret = privateIdsOf(stops);
  return draft.selection.filter(
    (item) =>
      item.source.kind === "trip" &&
      secret.has(item.source.mediaId) &&
      item.privateConfirmed !== true,
  );
};
