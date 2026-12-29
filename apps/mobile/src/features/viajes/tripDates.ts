import { dayNumberOn, daysBetween, nowInZone, tripStatus } from "@app/shared";

// La interfaz solo está traducida al español: los meses abreviados viven aquí.
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

const parts = (date: string) => {
  const [year = "", month = "1", day = "1"] = date.split("-");
  return { year, month: MONTHS[Number(month) - 1] ?? "", day: String(Number(day)) };
};

/** `14–17 oct 2026`, `30 oct – 2 nov 2026`, `30 dic 2026 – 2 ene 2027` o `14 oct 2026`. */
export function formatDateRange(startDate: string, endDate: string): string {
  const start = parts(startDate);
  const end = parts(endDate);
  if (startDate === endDate) return `${start.day} ${start.month} ${start.year}`;
  if (start.year !== end.year) {
    return `${start.day} ${start.month} ${start.year} – ${end.day} ${end.month} ${end.year}`;
  }
  if (start.month !== end.month) {
    return `${start.day} ${start.month} – ${end.day} ${end.month} ${end.year}`;
  }
  return `${start.day}–${end.day} ${start.month} ${start.year}`;
}

/** `30 dic`: el día y el mes, sin año (las tarjetas de los días del Plan). */
export function dayMonth(date: string): string {
  const { day, month } = parts(date);
  return `${day} ${month}`;
}

/** `3`, `3 y 4`, `2, 3 y 4`. */
export function listDays(days: number[]): string {
  if (days.length <= 1) return days.join("");
  return `${days.slice(0, -1).join(", ")} y ${String(days[days.length - 1])}`;
}

export type TripPhase = {
  status: "upcoming" | "ongoing" | "past";
  /** Día del viaje (1..N) si está en curso. */
  day: number | null;
  /** Días que faltan para empezar si es próximo. */
  daysToStart: number | null;
};

/** Estado del viaje con SU reloj (la zona del destino), no el del teléfono. */
export function tripPhase(
  trip: { startDate: string; endDate: string; timeZone: string },
  now: Date,
): TripPhase {
  const today = nowInZone(trip.timeZone, now).date;
  const status = tripStatus(trip, today);
  return {
    status,
    day: status === "ongoing" ? dayNumberOn(trip, today) : null,
    daysToStart: status === "upcoming" ? daysBetween(today, trip.startDate) : null,
  };
}

const WEEKDAYS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];

/** `mié 14 oct`. */
export function weekdayShortDate(date: string): string {
  const { day, month } = parts(date);
  const weekday = WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()] ?? "";
  return `${weekday} ${day} ${month}`;
}
