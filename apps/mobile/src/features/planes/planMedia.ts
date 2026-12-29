import type { MediaItem, ViewerMedia } from "../medios";
import { planMediaUri } from "./api";
import type { PlanDay, PlanDetail, PlanMedia, PlanStop } from "./api";

// Orden y reparto de las fotos y vídeos de un plan, como el itinerario: por día, dentro del día por
// parada y dentro de la parada por la posición que dio su autor. Lo sin parada va al final.

export type PlanMediaItem = {
  media: PlanMedia;
  /** Día de su parada, o `null` si el medio no cuelga de ninguna. */
  day: PlanDay | null;
  stop: PlanStop | null;
};

type WithMedia = Pick<PlanDetail, "itinerary" | "media">;

/**
 * La parada `stopId` del plan y su día: por su id en esta versión o, si no, por su linaje
 * (`originStopId`, el mismo en todas las versiones). Así un viaje, un lugar guardado o un enlace de
 * una versión anterior siguen encontrando su parada cuando se aprueba una versión nueva.
 */
export function findPlanStop(
  plan: Pick<PlanDetail, "itinerary">,
  stopId: string,
): { day: PlanDay; stop: PlanStop } | undefined {
  for (const match of [
    (s: PlanStop) => s.id === stopId,
    (s: PlanStop) => s.originStopId === stopId,
  ]) {
    for (const day of plan.itinerary) {
      const stop = day.stops.find(match);
      if (stop !== undefined) return { day, stop };
    }
  }
  return undefined;
}

/** Los medios del plan. */
export function mediaOf(plan: Pick<PlanDetail, "media">): PlanMedia[] {
  return plan.media;
}

/** Los medios del plan en el orden del itinerario. */
export function orderedMedia(plan: WithMedia): PlanMediaItem[] {
  const items: PlanMediaItem[] = [];
  const all = mediaOf(plan);
  const placed = new Set<string>();
  for (const day of plan.itinerary) {
    for (const stop of day.stops) {
      const own = all
        .filter((media) => media.stopId === stop.id)
        .sort((a, b) => a.position - b.position);
      for (const media of own) {
        placed.add(media.id);
        items.push({ media, day, stop });
      }
    }
  }
  const loose = all
    .filter((media) => !placed.has(media.id))
    .sort((a, b) => a.position - b.position);
  for (const media of loose) items.push({ media, day: null, stop: null });
  return items;
}

export type MediaGroup = {
  key: string;
  day: PlanDay | null;
  stop: PlanStop | null;
  items: PlanMediaItem[];
};

/** Los medios agrupados por día (`day`) o por parada (`stop`), sin grupos vacíos. */
export function groupMedia(plan: WithMedia, by: "day" | "stop"): MediaGroup[] {
  const groups: MediaGroup[] = [];
  for (const item of orderedMedia(plan)) {
    const key =
      by === "day"
        ? item.day === null
          ? "none"
          : `day-${String(item.day.day)}`
        : (item.stop?.id ?? "none");
    let group = groups.find((candidate) => candidate.key === key);
    if (group === undefined) {
      group = { key, day: item.day, stop: by === "stop" ? item.stop : null, items: [] };
      groups.push(group);
    }
    group.items.push(item);
  }
  return groups;
}

/** Cuántas fotos y cuántos vídeos hay. */
export function countMedia(media: readonly Pick<PlanMedia, "kind">[]) {
  const videos = media.filter((item) => item.kind === "video").length;
  return { photos: media.length - videos, videos };
}

const MONTHS = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

/** `octubre` para `2026-10-14`; `null` si no hay fecha. */
export function monthName(date: string | null): string | null {
  if (date === null) return null;
  const month = Number(date.split("-")[1]);
  return MONTHS[month - 1] ?? null;
}

/** `1 h`, `45 min`, `1 h 30`. */
export function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${String(minutes)} min`;
  const rest = minutes % 60;
  return rest === 0
    ? `${String(minutes / 60)} h`
    : `${String(Math.floor(minutes / 60))} h ${String(rest)}`;
}

/** `15:30 – 16:45`: la hora de la parada y su final. */
export function formatSpan(time: string, durationMinutes: number): string {
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  const end = Math.min(hours * 60 + minutes + durationMinutes, 23 * 60 + 59);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${time} – ${pad(Math.floor(end / 60))}:${pad(end % 60)}`;
}

/** El nivel de precio que más se repite entre las paradas de pago; `gratis` si todas lo son. */
export function planPriceLevel(plan: Pick<PlanDetail, "itinerary">): PlanStop["priceLevel"] {
  const counts = new Map<PlanStop["priceLevel"], number>();
  for (const day of plan.itinerary) {
    for (const stop of day.stops) {
      if (stop.priceLevel !== "gratis")
        counts.set(stop.priceLevel, (counts.get(stop.priceLevel) ?? 0) + 1);
    }
  }
  let best: PlanStop["priceLevel"] = "gratis";
  let most = 0;
  for (const [level, count] of counts) {
    if (count > most || (count === most && level.length > best.length)) {
      best = level;
      most = count;
    }
  }
  return best;
}

/**
 * El medio como lo pintan las tiras, el carrusel y el visor: foto (o portada del vídeo), pública.
 * `saved` es la miniatura que ya está en el móvil (plan guardado): se usa en lugar de la de la API.
 */
export function mediaItem(
  planId: string,
  media: PlanMedia,
  size: "thumb" | "full",
  saved: string | null = null,
  headers?: Record<string, string>,
): MediaItem {
  const variant = media.kind === "video" ? "portada" : size === "thumb" ? "miniatura" : "imagen";
  return {
    id: media.id,
    kind: media.kind,
    source: {
      uri: size === "thumb" && saved !== null ? saved : planMediaUri(planId, media.id, variant),
      ...(headers === undefined ? {} : { headers }),
    },
    durationSeconds: media.durationSeconds,
  };
}

/** El medio para el visor: foto a pantalla completa, o vídeo con su portada. */
export function viewerMedia(
  planId: string,
  media: PlanMedia,
  headers?: Record<string, string>,
): ViewerMedia {
  const auth = headers === undefined ? {} : { headers };
  const source = (variant: "imagen" | "portada") => ({
    uri: planMediaUri(planId, media.id, variant),
    ...auth,
  });
  return {
    ...mediaItem(planId, media, "full", null, headers),
    image: media.kind === "photo" ? source("imagen") : null,
    ...(media.kind === "video"
      ? {
          video: {
            uri: planMediaUri(planId, media.id, "video"),
            ...auth,
            poster: source("portada"),
          },
        }
      : {}),
  };
}
