import { canEditPlan, type TripSummary } from "../viajes";
import type { Booking } from "./api";

// Lo que la app enseña de la Cartera según tu rol. Solo oculta: quien decide es la API.

/** Guardar para todo el grupo es de organizador y viajero, como el plan. */
export const canShareWithGroup = (trip: Pick<TripSummary, "myRole">): boolean => canEditPlan(trip);

/** Una privada solo la toca quien la creó; una del grupo, organizador y viajero. */
export const canEditBooking = (
  trip: Pick<TripSummary, "myRole">,
  booking: Pick<Booking, "visibility" | "mine">,
): boolean => (booking.visibility === "private" ? booking.mine : canEditPlan(trip));
