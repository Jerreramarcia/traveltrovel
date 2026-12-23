import type { DataExportRegistry } from "../../../platform/data-export.js";
import type { BookingRepository } from "./booking-repository.js";

/**
 * Registra la sección `cartera` de la descarga de datos: las reservas que la persona creó, en
 * todos sus viajes, sin ficheros ni claves de almacenamiento.
 */
export function registerBookingExport(
  registry: DataExportRegistry,
  deps: { repo: Pick<BookingRepository, "listCreatedBy"> },
): void {
  registry.register("cartera", async ({ profileId }) => ({
    bookings: (await deps.repo.listCreatedBy(profileId)).map((b) => ({
      id: b.id,
      tripId: b.tripId,
      visibility: b.visibility,
      kind: b.kind,
      title: b.title,
      startDate: b.startDate,
      startTime: b.startTime,
      endDate: b.endDate,
      endTime: b.endTime,
      locator: b.locator,
      notes: b.notes,
      price: b.price,
      code: b.code,
      createdAt: b.createdAt.toISOString(),
      updatedAt: b.updatedAt.toISOString(),
    })),
  }));
}
