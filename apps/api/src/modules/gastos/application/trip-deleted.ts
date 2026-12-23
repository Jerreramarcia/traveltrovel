import type { DomainEvent } from "@app/shared";
import type { ExpenseRepository } from "./expense-repository.js";

/** Lo que `gastos` necesita de `viajes.TripDeleted` (`gastos` no importa `viajes`). */
export type TripDeletedEvent = DomainEvent & { type: "viajes.TripDeleted"; tripId: string };

/** Eliminar un viaje borra sus gastos, pagos y recordatorios (spec §6.2). */
export async function handleTripDeleted(
  repo: Pick<ExpenseRepository, "deleteTripData">,
  event: Pick<TripDeletedEvent, "tripId">,
): Promise<void> {
  await repo.deleteTripData(event.tripId);
}
