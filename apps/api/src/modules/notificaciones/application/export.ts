import type { DataExportRegistry } from "../../../platform/data-export.js";
import type { NotificationRepository } from "./notification-repository.js";

/** Registra la sección `notificaciones` de la descarga de datos: los avisos que recibió la persona. */
export function registerNotificationsExport(
  registry: DataExportRegistry,
  deps: { repo: NotificationRepository },
): void {
  registry.register("notificaciones", async ({ profileId }) => {
    const received = await deps.repo.listReceivedBy(profileId);
    return received.map((n) => ({
      type: n.type,
      tripName: n.tripName,
      actorName: n.actorName,
      role: n.role,
      detail: n.detail,
      createdAt: n.createdAt,
      readAt: n.readAt,
    }));
  });
}
