import type { TripSummary } from "./api";

// Lo que la app enseña según tu rol en el viaje. Solo oculta: quien decide es la API.

/**
 * Organizador y viajero editan el plan (viaje y paradas). «Solo ver» y «Solo gastos» lo leen:
 * quien solo gasta no toca el plan.
 */
export const canEditPlan = (trip: Pick<TripSummary, "myRole">): boolean =>
  trip.myRole === "organizer" || trip.myRole === "traveler";

/** Gastos y pagos los escriben todos menos «Solo ver»; «Solo gastos» sí. */
export const canEditExpenses = (trip: Pick<TripSummary, "myRole">): boolean =>
  trip.myRole !== "viewer";

/** Archivar, reabrir, eliminar e invitar son solo del organizador. */
export const isOrganizer = (trip: Pick<TripSummary, "myRole">): boolean =>
  trip.myRole === "organizer";
