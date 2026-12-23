import { daysBetween } from "@app/shared";
import type { Booking } from "./api";

export type BookingOnDay = { booking: Booking; night?: { n: number; of: number } };

/**
 * Reservas que tocan un día (`YYYY-MM-DD`). Un alojamiento con `endDate` sale cada noche, desde
 * `startDate` hasta la víspera de `endDate` (el día de salida no); las demás, solo en `startDate`.
 */
export function bookingsOnDay(bookings: Booking[], date: string): BookingOnDay[] {
  const result: BookingOnDay[] = [];
  for (const booking of bookings) {
    if (
      booking.kind === "lodging" &&
      booking.endDate !== null &&
      booking.endDate > booking.startDate
    ) {
      if (date >= booking.startDate && date < booking.endDate) {
        result.push({
          booking,
          night: {
            n: daysBetween(booking.startDate, date) + 1,
            of: daysBetween(booking.startDate, booking.endDate),
          },
        });
      }
    } else if (booking.startDate === date) {
      result.push({ booking });
    }
  }
  return result;
}
