import type { Cursor, Notification } from "../domain/notification.js";

export interface NotificationRepository {
  insertMany(notifications: Notification[]): Promise<void>;
  /** ¿Hay un `plan_changed` de este autor para esta persona en este viaje desde `since`? */
  hasPlanChangedSince(
    recipientProfileId: string,
    tripId: string,
    actorProfileId: string | null,
    since: Date,
  ): Promise<boolean>;
  /** De la más nueva a la más antigua (`createdAt`, `id`), a partir de `after` sin incluirlo. */
  list(recipientProfileId: string, after: Cursor | null, limit: number): Promise<Notification[]>;
  countUnread(recipientProfileId: string): Promise<number>;
  /** Marca las no leídas; con `upTo`, solo las creadas hasta ese momento (incluido). */
  markAllRead(recipientProfileId: string, at: Date, upTo?: Date): Promise<void>;
  /** Todos los recibidos, para la descarga de datos. */
  listReceivedBy(recipientProfileId: string): Promise<Notification[]>;
  deleteReceivedBy(recipientProfileId: string): Promise<void>;
  /** Los avisos que causó esa persona quedan con ese nombre y sin `actorProfileId`. */
  anonymizeActor(actorProfileId: string, name: string): Promise<void>;
}
