import type {
  Cursor,
  Notification,
  NotificationDetail,
  NotificationType,
} from "../domain/notification.js";

export interface NotificationRepository {
  insertMany(notifications: Notification[]): Promise<void>;
  /** El aviso más reciente de ese tipo, para esa persona, viaje y autor, creado desde `since`. */
  findRecent(
    type: NotificationType,
    recipientProfileId: string,
    tripId: string,
    actorProfileId: string | null,
    since: Date,
  ): Promise<Notification | null>;
  /** Agrupa un aviso con otro nuevo: cambia el detalle y la fecha, y vuelve a estar sin leer. */
  regroup(id: string, detail: NotificationDetail, createdAt: Date): Promise<void>;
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
  /** El nombre de esa persona en `detail.subjectName` pasa a `name` y se suelta su id. */
  anonymizeSubject(subjectProfileId: string, name: string): Promise<void>;
}
