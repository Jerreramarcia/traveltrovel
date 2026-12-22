import type { StatusTone } from "@app/ui";
import type { TFunction } from "i18next";
import type { TripSummary } from "./api";
import { tripPhase } from "./tripDates";

// Tono de la etiqueta de estado del boceto: en curso verde, próximo neutro, pasado y archivado grises.
const TONE = { ongoing: "accent", upcoming: "neutral", past: "muted" } as const;

/** Etiqueta de estado de un viaje (En curso, Faltan N días, Pasado o Archivado) con su tono. */
export function tripBadge(t: TFunction, trip: TripSummary): { label: string; tone: StatusTone } {
  const phase = tripPhase(trip, new Date());
  if (trip.archived) return { label: t("viajes.status.archived"), tone: "muted" };
  const label =
    phase.status === "ongoing"
      ? t("viajes.status.ongoingDay", { day: phase.day, total: trip.dayCount })
      : phase.status === "upcoming"
        ? t("viajes.status.inDays", { count: phase.daysToStart ?? 0 })
        : t("viajes.status.past");
  return { label, tone: TONE[phase.status] };
}
