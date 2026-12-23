import { DomainError, daysBetween, type Currency, type Money } from "@app/shared";

/**
 * Lugar de un viaje o de una parada. Misma forma que `Place` de `lugares`: el dominio solo puede
 * importar `@app/shared`, así que se repite aquí y el tipo estructural encaja en los dos sentidos.
 */
export type TripPlace = {
  lat: number;
  lng: number;
  name: string;
  address: string | null;
  source: "search" | "map" | "link";
  ref: string | null;
};

/** Traslado a pie desde la parada anterior; misma forma que `TravelEstimate` de `lugares`. */
export type StopTravel = {
  distanceMeters: number;
  minutes: number;
  mode: "walk";
  estimator: string;
};

/** Un viaje dura como mucho 90 días (contando el primero y el último). */
export const MAX_TRIP_DAYS = 90;

export type Trip = {
  id: string;
  ownerProfileId: string;
  name: string;
  destination: TripPlace;
  /** Zona horaria IANA del destino: manda sobre el estado del viaje y «Ahora». */
  timeZone: string;
  /** `YYYY-MM-DD`. */
  startDate: string;
  /** `YYYY-MM-DD`. */
  endDate: string;
  /** Divisa en la que se reparten los gastos del viaje; no cambia una vez hay gastos. */
  currency: Currency;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export type Stop = {
  id: string;
  tripId: string;
  /** Empieza en 1. */
  dayNumber: number;
  /** Empieza en 0 dentro de cada día. */
  position: number;
  place: TripPlace;
  /** `HH:mm` (24 h) o null. */
  startTime: string | null;
  durationMinutes: number | null;
  estimatedCost: Money | null;
  notes: string | null;
  travelFromPrevious: StopTravel | null;
  createdAt: Date;
  updatedAt: Date;
};

/** `end >= start` y como mucho `MAX_TRIP_DAYS` días. Fechas `YYYY-MM-DD`. */
export function validateTripDates(start: string, end: string): void {
  const days = daysBetween(start, end) + 1;
  if (days < 1) {
    throw new DomainError("INVALID_REQUEST", "La fecha de fin es anterior a la de inicio", 400);
  }
  if (days > MAX_TRIP_DAYS) {
    throw new DomainError(
      "INVALID_REQUEST",
      `Un viaje dura como mucho ${String(MAX_TRIP_DAYS)} días`,
      400,
    );
  }
}
