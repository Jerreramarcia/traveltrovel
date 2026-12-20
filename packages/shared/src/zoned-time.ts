// Fechas `YYYY-MM-DD` y horas `HH:mm` (24 h). Puro: funciona en Workers y en Hermes.

const MS_PER_DAY = 86_400_000;

/** `YYYY-MM-DD` → ms UTC a mediodía, para no depender de la zona del proceso. */
function toUtcNoon(date: string): number {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, d, 12);
}

function toMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number) as [number, number];
  return h * 60 + m;
}

/** Fecha y hora locales de `timeZone` en el instante `now`. */
export function nowInZone(timeZone: string, now: Date): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(now);
  const get = (type: string): string => parts.find((p) => p.type === type)?.value ?? "00";
  // Algunos motores devuelven "24" a medianoche aun con h23.
  const hour = get("hour") === "24" ? "00" : get("hour");
  return { date: `${get("year")}-${get("month")}-${get("day")}`, time: `${hour}:${get("minute")}` };
}

export function addDays(date: string, days: number): string {
  return new Date(toUtcNoon(date) + days * MS_PER_DAY).toISOString().slice(0, 10);
}

/** Días de `from` a `to` (negativo si `to` es anterior). */
export function daysBetween(from: string, to: string): number {
  return Math.round((toUtcNoon(to) - toUtcNoon(from)) / MS_PER_DAY);
}

type DateRange = { startDate: string; endDate: string };

export function tripStatus(trip: DateRange, today: string): "upcoming" | "ongoing" | "past" {
  if (today < trip.startDate) return "upcoming";
  if (today > trip.endDate) return "past";
  return "ongoing";
}

/** Día del viaje (1..N) si `today` está dentro; si no, null. */
export function dayNumberOn(trip: DateRange, today: string): number | null {
  if (today < trip.startDate || today > trip.endDate) return null;
  return daysBetween(trip.startDate, today) + 1;
}

/** Minutos de `from` a `to`, dos `HH:mm` del mismo día. */
export function minutesUntil(from: string, to: string): number {
  return toMinutes(to) - toMinutes(from);
}

type TimedStop = { id: string; startTime: string | null; durationMinutes: number | null };

/**
 * «Ahora» y «Después» de un día. Las paradas vienen en su orden.
 * Ahora: de su hora a hora + duración; sin duración, hasta la siguiente parada
 * con hora o el fin del día; las sin hora nunca. Si varias encajan, la que empezó
 * más tarde. Después: la primera parada con hora posterior a `time`.
 */
export function nowAndNext(
  stops: TimedStop[],
  time: string,
): { nowId: string | null; nextId: string | null } {
  const now = toMinutes(time);
  const timed = stops.filter((s) => s.startTime !== null);
  let nowId: string | null = null;
  let nextId: string | null = null;
  timed.forEach((stop, i) => {
    const start = toMinutes(stop.startTime as string);
    if (nextId === null && start > now) nextId = stop.id;
    const following = timed[i + 1]?.startTime;
    const end =
      stop.durationMinutes !== null
        ? start + stop.durationMinutes
        : following != null
          ? toMinutes(following)
          : 24 * 60;
    if (start <= now && now < end) nowId = stop.id;
  });
  return { nowId, nextId };
}
