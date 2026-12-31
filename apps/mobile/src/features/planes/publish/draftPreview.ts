import { i18n } from "../../../lib/i18n";
import type { MediaItem } from "../../medios";
import type { Trip } from "../../viajes";
import type { PlanDetail, PlanMedia } from "../api";
import { mediaItem } from "../planMedia";
import { type Item, itemsOf } from "./album";
import type { Draft } from "./api";

type Sizes = { thumb: MediaItem["source"]; full: MediaItem["source"] };

/** Lo que pinta la ficha de un plan: uno publicado o la vista previa de un borrador. */
export type PlanView = PlanDetail & {
  /** Solo en la vista previa: de dónde sale cada medio (el plan aún no lo sirve a todos). */
  sources?: Readonly<Record<string, Sizes>>;
  /** Solo en la vista previa: las paradas aún sin precio, que no se dan por gratis. */
  unpriced?: readonly string[];
};

/** Un medio de la ficha como lo pintan las tiras y el carrusel. */
export function viewMedia(
  view: PlanView,
  media: PlanMedia,
  size: "thumb" | "full",
  saved: string | null = null,
): MediaItem {
  const own = view.sources?.[media.id];
  return own === undefined
    ? mediaItem(view.id, media, size, saved)
    : {
        id: media.id,
        kind: media.kind,
        durationSeconds: media.durationSeconds,
        source: own[size],
      };
}

/**
 * El borrador como lo verán los viajeros. Lo que aún falta toma el valor que pondría la API al
 * enviarlo (ritmo medio) o queda en blanco.
 */
export function draftToPlanView(
  draft: Draft,
  media: (source: Item["source"], size: "thumb" | "full") => MediaItem,
  trip: Trip | null,
): PlanView {
  const stops = draft.itinerary.flatMap((day) => day.stops);
  const sources: Record<string, Sizes> = {};
  const chosen: PlanMedia[] = stops.flatMap((stop) =>
    itemsOf(draft.selection, stop.id).map((item, position) => {
      const thumb = media(item.source, "thumb");
      sources[thumb.id] = { thumb: thumb.source, full: media(item.source, "full").source };
      return {
        id: thumb.id,
        kind: thumb.kind,
        stopId: stop.id,
        width: 1,
        height: 1,
        durationSeconds: thumb.kind === "video" ? (thumb.durationSeconds ?? 0) : null,
        position,
      };
    }),
  );
  const { details } = draft;
  return {
    id: draft.planId,
    version: draft.version,
    title: details.title,
    city: trip?.destination.name ?? "",
    country: "",
    timeZone: trip?.timeZone ?? "UTC",
    days: draft.itinerary.length,
    stops: stops.length,
    categories: details.categories,
    author: { kind: "profile", name: i18n.t("planes.publish.review.you"), profileLink: null },
    uses: 0,
    // La portada, como la elige la API: la primera foto o, si solo hay vídeos, el primero.
    cover: chosen.find((one) => one.kind === "photo") ?? chosen[0] ?? null,
    featured: false,
    // Una vista previa: ni insignia (la decide la revisión) ni nota (llega con las reseñas).
    verified: false,
    rating: { average: null, count: 0 },
    summary: details.summary,
    forWhom: details.forWhom,
    pace: details.pace ?? "medio",
    bestTime: details.bestTime,
    budgetPerDayEur: details.budgetPerDayEur,
    tips: details.tips.filter((tip) => tip.trim() !== ""),
    checkedOn: null,
    itinerary: draft.itinerary.map((day) => ({
      day: day.day,
      title: day.title,
      excursion: day.excursion,
      stops: day.stops.map((stop) => ({
        id: stop.id,
        originStopId: stop.id,
        time: stop.time ?? "",
        durationMinutes: stop.durationMinutes ?? 60,
        name: stop.name,
        kind: stop.kind,
        neighborhood: stop.neighborhood,
        lat: stop.lat ?? 0,
        lng: stop.lng ?? 0,
        priceLevel: stop.priceLevel ?? "gratis",
        isHiddenGem: stop.isHiddenGem,
        whatToDo: stop.whatToDo,
        tip: stop.tip,
        travelToNext: stop.travelToNext,
      })),
    })),
    media: chosen,
    hiddenByAuthor: false,
    saved: false,
    sources,
    unpriced: stops.filter((stop) => stop.priceLevel === null).map((stop) => stop.id),
  };
}
