import { and, desc, eq, gte, isNull, lt, lte, or, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type { NotificationRepository } from "../application/notification-repository.js";
import {
  detailOf,
  type Cursor,
  type Notification,
  type NotificationDetail,
  type NotificationType,
} from "../domain/notification.js";
import { notifications } from "./schema.js";

type Row = typeof notifications.$inferSelect;

// `type` y `role` son `text`: los valores válidos los garantiza la capa de aplicación.
const toNotification = (row: Row): Notification => ({
  id: row.id,
  recipientProfileId: row.recipientProfileId,
  type: row.type as Notification["type"],
  tripId: row.tripId,
  planId: row.planId,
  tripName: row.tripName,
  actorProfileId: row.actorProfileId,
  actorName: row.actorName,
  role: row.role as Notification["role"],
  // Los de antes de la 6b no llevan `kind` ni `stopId`.
  detail: row.detail === null ? null : detailOf(row.detail as Partial<NotificationDetail>),
  subjectProfileId: row.subjectProfileId,
  createdAt: row.createdAt,
  readAt: row.readAt,
});

export class DrizzleNotificationRepository implements NotificationRepository {
  constructor(private readonly db: PostgresJsDatabase) {}

  async insertMany(list: Notification[]): Promise<void> {
    if (list.length === 0) return;
    await this.db.insert(notifications).values(list);
  }

  async findRecent(
    type: NotificationType,
    recipientProfileId: string,
    tripId: string,
    actorProfileId: string | null,
    since: Date,
  ): Promise<Notification | null> {
    const [row] = await this.db
      .select()
      .from(notifications)
      .where(
        and(
          eq(notifications.recipientProfileId, recipientProfileId),
          eq(notifications.type, type),
          eq(notifications.tripId, tripId),
          actorProfileId === null
            ? isNull(notifications.actorProfileId)
            : eq(notifications.actorProfileId, actorProfileId),
          gte(notifications.createdAt, since),
        ),
      )
      .orderBy(desc(notifications.createdAt), desc(notifications.id))
      .limit(1);
    return row ? toNotification(row) : null;
  }

  async regroup(id: string, detail: NotificationDetail, createdAt: Date): Promise<void> {
    await this.db
      .update(notifications)
      .set({ detail, createdAt, readAt: null })
      .where(eq(notifications.id, id));
  }

  async list(
    recipientProfileId: string,
    after: Cursor | null,
    limit: number,
  ): Promise<Notification[]> {
    const rows = await this.db
      .select()
      .from(notifications)
      .where(
        and(
          eq(notifications.recipientProfileId, recipientProfileId),
          after
            ? or(
                lt(notifications.createdAt, after.createdAt),
                and(eq(notifications.createdAt, after.createdAt), lt(notifications.id, after.id)),
              )
            : undefined,
        ),
      )
      .orderBy(desc(notifications.createdAt), desc(notifications.id))
      .limit(limit);
    return rows.map(toNotification);
  }

  async countUnread(recipientProfileId: string): Promise<number> {
    const [row] = await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(notifications)
      .where(
        and(eq(notifications.recipientProfileId, recipientProfileId), isNull(notifications.readAt)),
      );
    return row?.n ?? 0;
  }

  async markAllRead(recipientProfileId: string, at: Date, upTo?: Date): Promise<void> {
    await this.db
      .update(notifications)
      .set({ readAt: at })
      .where(
        and(
          eq(notifications.recipientProfileId, recipientProfileId),
          isNull(notifications.readAt),
          upTo === undefined ? undefined : lte(notifications.createdAt, upTo),
        ),
      );
  }

  async listReceivedBy(recipientProfileId: string): Promise<Notification[]> {
    const rows = await this.db
      .select()
      .from(notifications)
      .where(eq(notifications.recipientProfileId, recipientProfileId))
      .orderBy(desc(notifications.createdAt), desc(notifications.id));
    return rows.map(toNotification);
  }

  async deleteReceivedBy(recipientProfileId: string): Promise<void> {
    await this.db
      .delete(notifications)
      .where(eq(notifications.recipientProfileId, recipientProfileId));
  }

  async anonymizeSubject(subjectProfileId: string, name: string): Promise<void> {
    await this.db
      .update(notifications)
      .set({
        subjectProfileId: null,
        detail: sql`jsonb_set(${notifications.detail}, '{subjectName}', to_jsonb(${name}::text))`,
      })
      .where(eq(notifications.subjectProfileId, subjectProfileId));
  }

  async anonymizeActor(actorProfileId: string, name: string): Promise<void> {
    await this.db
      .update(notifications)
      .set({ actorProfileId: null, actorName: name })
      .where(eq(notifications.actorProfileId, actorProfileId));
  }
}
