import type { TFunction } from "i18next";
import { formatDateRange } from "../viajes";

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const WEEK_DAYS = 7;

const pad = (value: number) => String(value).padStart(2, "0");

/** Fecha local del teléfono en `YYYY-MM-DD`. */
const localDate = (date: Date) =>
  `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** Días de calendario (hora local) entre las dos fechas: 1 es «ayer». */
function calendarDaysBetween(from: Date, to: Date): number {
  const start = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  const end = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((end - start) / (24 * HOUR_MS));
}

/**
 * Cuándo llegó un aviso, como en el boceto: «Ahora», «Hace 20 min», «Hace 2 h», «Ayer»,
 * «Hace 3 días» y, pasada una semana, la fecha («9 oct 2030»).
 */
export function timeAgo(t: TFunction, createdAt: string, now: Date): string {
  const created = new Date(createdAt);
  const elapsed = now.getTime() - created.getTime();
  if (elapsed < MINUTE_MS) return t("notificaciones.time.now");
  const days = calendarDaysBetween(created, now);
  if (elapsed < HOUR_MS) {
    return t("notificaciones.time.minutes", { count: Math.floor(elapsed / MINUTE_MS) });
  }
  if (days === 0) return t("notificaciones.time.hours", { count: Math.floor(elapsed / HOUR_MS) });
  if (days === 1) return t("notificaciones.time.yesterday");
  if (days < WEEK_DAYS) return t("notificaciones.time.days", { count: days });
  const date = localDate(created);
  return formatDateRange(date, date);
}
