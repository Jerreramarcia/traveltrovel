import type { Booking } from "./api";

// Fechas de las reservas: `YYYY-MM-DD` y `HH:mm` locales, tal como vienen en la reserva. Nunca se
// pasan por la zona del móvil. La interfaz solo está en español: meses y días viven aquí, como en
// `viajes/tripDates`.

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const WEEKDAYS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

function parts(date: string) {
  const [year = 0, month = 1, day = 1] = date.split("-").map(Number);
  return { year, month, day, monthName: MONTHS[month - 1] ?? "" };
}

/** `Lun 14 oct`. */
export function dayLabel(date: string): string {
  const { year, month, day, monthName } = parts(date);
  const weekday = WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()] ?? "";
  return `${weekday} ${String(day)} ${monthName}`;
}

/** `14–17 oct` o `30 oct – 2 nov`, sin el año (el viaje ya lo dice). */
export function rangeLabel(startDate: string, endDate: string): string {
  const start = parts(startDate);
  const end = parts(endDate);
  if (start.month === end.month && start.year === end.year) {
    return `${String(start.day)}–${String(end.day)} ${start.monthName}`;
  }
  return `${String(start.day)} ${start.monthName} – ${String(end.day)} ${end.monthName}`;
}

/** Con varios días (alojamiento), el rango; si no, la hora de inicio (o nada). */
export function listWhen(
  booking: Pick<Booking, "startDate" | "startTime" | "endDate">,
): string | null {
  if (booking.endDate !== null && booking.endDate !== booking.startDate) {
    return rangeLabel(booking.startDate, booking.endDate);
  }
  return booking.startTime;
}

/** `Lun 14 oct · 07:40`, `Lun 14 oct · 15:00 – Jue 17 oct · 11:00` o `Lun 14 oct · 07:40 – 09:10`. */
export function detailWhen(
  booking: Pick<Booking, "startDate" | "startTime" | "endDate" | "endTime">,
): string {
  const at = (date: string, time: string | null) =>
    time === null ? dayLabel(date) : `${dayLabel(date)} · ${time}`;
  const start = at(booking.startDate, booking.startTime);
  if (booking.endDate === null || booking.endDate === booking.startDate) {
    return booking.endTime === null ? start : `${start} – ${booking.endTime}`;
  }
  return `${start} – ${at(booking.endDate, booking.endTime)}`;
}

const pad = (value: number) => String(value).padStart(2, "0");

/** `2030-10-14` a `14/10/2030`, como se escribe en el formulario. */
export const toInputDate = (date: string): string => {
  const { year, month, day } = parts(date);
  return `${pad(day)}/${pad(month)}/${String(year)}`;
};

/** `14/10/2030` a `2030-10-14`; `null` si ese día no existe. */
export function fromInputDate(text: string): string | null {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text.trim());
  if (match === null) return null;
  const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  const exists =
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return exists ? `${String(year)}-${pad(month)}-${pad(day)}` : null;
}

/** `9:05` o `09:05` a `09:05`; `null` si no es una hora. */
export function fromInputTime(text: string): string | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(text.trim());
  if (match === null) return null;
  const [hours, minutes] = [Number(match[1]), Number(match[2])];
  return hours < 24 && minutes < 60 ? `${pad(hours)}:${pad(minutes)}` : null;
}
