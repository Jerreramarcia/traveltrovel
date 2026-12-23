import { DomainError } from "@app/shared";

/** Formateador de días `YYYY-MM-DD` en una zona IANA; lanza 400 si la zona no existe. */
export function dayFormatter(tz: string): (date: Date) => string {
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
  } catch {
    throw new DomainError("INVALID_REQUEST", "Zona horaria no válida", 400);
  }
  return (date) => {
    const part = (type: string) =>
      formatter.formatToParts(date).find((p) => p.type === type)?.value;
    return `${part("year") ?? ""}-${part("month") ?? ""}-${part("day") ?? ""}`;
  };
}
