// Fechas del calendario de rango. Fechas como `YYYY-MM-DD`; los nombres, fijos en español
// (la interfaz solo está traducida a este idioma y `Intl` no es fiable en Hermes).

export const MONTH_NAMES = [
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
] as const;

// En el orden de `Date.getDay()` (domingo primero).
const WEEKDAYS = [
  "domingo",
  "lunes",
  "martes",
  "miércoles",
  "jueves",
  "viernes",
  "sábado",
] as const;
const MONTHS_SHORT = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "sep",
  "oct",
  "nov",
  "dic",
];

/** Iniciales de los días, empezando en lunes. */
export const WEEKDAY_INITIALS = ["L", "M", "X", "J", "V", "S", "D"] as const;

export type MonthView = { year: number; month: number };

const pad = (n: number) => String(n).padStart(2, "0");

export const isIsoDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);

export function toIso(year: number, month: number, day: number): string {
  return `${String(year)}-${pad(month + 1)}-${pad(day)}`;
}

export function parseIso(iso: string): { year: number; month: number; day: number } {
  const [year = 0, month = 1, day = 1] = iso.split("-").map(Number);
  return { year, month: month - 1, day };
}

/** Hoy en el reloj del teléfono. */
export function todayIso(now: Date = new Date()): string {
  return toIso(now.getFullYear(), now.getMonth(), now.getDate());
}

export function monthOf(iso: string): MonthView {
  const { year, month } = parseIso(iso);
  return { year, month };
}

export function shiftMonth({ year, month }: MonthView, delta: number): MonthView {
  const index = year * 12 + month + delta;
  return { year: Math.floor(index / 12), month: ((index % 12) + 12) % 12 };
}

const weekdayOf = (iso: string) => {
  const { year, month, day } = parseIso(iso);
  return new Date(year, month, day, 12).getDay();
};

/** Casillas del mes por semanas (lunes primero); `null` rellena los huecos. */
export function monthWeeks({ year, month }: MonthView): (string | null)[][] {
  const first = (weekdayOf(toIso(year, month, 1)) + 6) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  const cells: (string | null)[] = [
    ...Array<null>(first).fill(null),
    ...Array.from({ length: days }, (_, i) => toIso(year, month, i + 1)),
  ];
  while (cells.length % 7 !== 0) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, row) => cells.slice(row * 7, row * 7 + 7));
}

/** `Febrero 2027`. */
export function monthTitle({ year, month }: MonthView): string {
  const name = MONTH_NAMES[month] ?? "";
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${String(year)}`;
}

/** `domingo 14 de febrero de 2027`. */
export function longDate(iso: string): string {
  const { year, month, day } = parseIso(iso);
  return `${WEEKDAYS[weekdayOf(iso)] ?? ""} ${String(day)} de ${MONTH_NAMES[month] ?? ""} de ${String(year)}`;
}

/** `Dom 14 feb`. */
export function shortDate(iso: string): string {
  const { month, day } = parseIso(iso);
  const weekday = (WEEKDAYS[weekdayOf(iso)] ?? "").slice(0, 3);
  return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)} ${String(day)} ${MONTHS_SHORT[month] ?? ""}`;
}
