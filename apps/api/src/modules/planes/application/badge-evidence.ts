import type { BadgeEvidence } from "@app/contracts";
import type { PlanVersion } from "../domain/plan.js";
import type { PlacedBy } from "./ports.js";

/** Minutos de un día sin horas fijas: de 08:00 a 24:00. */
export const DAY_MINUTES_WITHOUT_TIMES = 960;
const MIDNIGHT = 24 * 60;

/**
 * Una foto del viaje de origen tal como la ve la revisión: la parada del plan que prueba (la que
 * sale de la parada del viaje donde se colocó la foto), su fecha y día en el viaje y cómo se colocó.
 */
export type EvidencePhoto = {
  /** La parada del plan. */
  stopId: string;
  /** `YYYY-MM-DDTHH:mm`, la hora local de la cámara, o `null`. */
  takenAt: string | null;
  /** El día del viaje en que se colocó. */
  dayNumber: number | null;
  placedBy: PlacedBy | null;
};

export type EvidenceTrip = {
  startDate: string;
  endDate: string;
  /**
   * El día del viaje del que salió cada parada del plan. Los días del plan van seguidos y los del
   * viaje pueden no (un día sin paradas no pasa al plan). Sin dato, el día del plan.
   */
  stopDays: ReadonlyMap<string, number>;
};

/** `HH:mm` en minutos desde medianoche, o `null` si no es una hora. */
function minutesOf(time: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

/**
 * Las pruebas de «Plan probado» (spec 6b §2.4.2), sin leer nada: por parada, las fotos del viaje,
 * las que tienen fecha dentro del viaje y el día de la parada y las colocadas por la ubicación del
 * móvil; una parada tiene pruebas con al menos una de cada. Por día, la suma de duraciones y
 * traslados frente a los minutos que da el día: desde la primera parada hasta las 24:00, o 960 si
 * el plan no fija la hora.
 */
export function badgeEvidence(
  version: PlanVersion,
  tripPhotos: EvidencePhoto[],
  trip: EvidenceTrip,
): BadgeEvidence {
  const stops = version.itinerary.flatMap((day) =>
    day.stops.map((stop) => {
      const dayNumber = trip.stopDays.get(stop.id) ?? day.day;
      const photos = tripPhotos.filter((p) => p.stopId === stop.id);
      const datedInTrip = photos.filter((p) => {
        if (p.takenAt === null || p.dayNumber !== dayNumber) return false;
        // La hora de la cámara es local: su fecha se compara tal cual con las del viaje.
        const date = p.takenAt.slice(0, 10);
        return date >= trip.startDate && date <= trip.endDate;
      }).length;
      return {
        stopId: stop.id,
        name: stop.name,
        tripPhotos: photos.length,
        datedInTrip,
        placedByGps: photos.filter((p) => p.placedBy === "gps").length,
      };
    }),
  );
  const days = version.itinerary.map((day) => {
    const plannedMinutes = day.stops.reduce(
      (sum, s) => sum + s.durationMinutes + (s.travelToNext?.minutes ?? 0),
      0,
    );
    const start = day.stops[0] ? minutesOf(day.stops[0].time) : null;
    return {
      dayNumber: day.day,
      plannedMinutes,
      availableMinutes: start === null ? DAY_MINUTES_WITHOUT_TIMES : MIDNIGHT - start,
    };
  });
  return {
    stops,
    days,
    summary: {
      stopsWithEvidence: stops.filter((s) => s.datedInTrip >= 1 && s.placedByGps >= 1).length,
      totalStops: stops.length,
    },
  };
}
