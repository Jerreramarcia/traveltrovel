import type { Cursor, Notification } from "../domain/notification.js";
import type { NotificationRepository } from "../application/notification-repository.js";

export class InMemoryNotificationRepository implements NotificationRepository {
  private items: Notification[] = [];

  insertMany(notifications: Notification[]): Promise<void> {
    this.items.push(...notifications.map((n) => ({ ...n })));
    return Promise.resolve();
  }

  hasPlanChangedSince(
    recipientProfileId: string,
    tripId: string,
    actorProfileId: string | null,
    since: Date,
  ): Promise<boolean> {
    return Promise.resolve(
      this.items.some(
        (n) =>
          n.type === "plan_changed" &&
          n.recipientProfileId === recipientProfileId &&
          n.tripId === tripId &&
          n.actorProfileId === actorProfileId &&
          n.createdAt >= since,
      ),
    );
  }

  list(recipientProfileId: string, after: Cursor | null, limit: number): Promise<Notification[]> {
    const mine = this.items
      .filter((n) => n.recipientProfileId === recipientProfileId)
      .sort(
        (a, b) =>
          b.createdAt.getTime() - a.createdAt.getTime() || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0),
      );
    const rest = after
      ? mine.filter(
          (n) =>
            n.createdAt < after.createdAt ||
            (n.createdAt.getTime() === after.createdAt.getTime() && n.id < after.id),
        )
      : mine;
    return Promise.resolve(rest.slice(0, limit).map((n) => ({ ...n })));
  }

  countUnread(recipientProfileId: string): Promise<number> {
    return Promise.resolve(
      this.items.filter((n) => n.recipientProfileId === recipientProfileId && n.readAt === null)
        .length,
    );
  }

  markAllRead(recipientProfileId: string, at: Date, upTo?: Date): Promise<void> {
    for (const n of this.items) {
      if (n.recipientProfileId !== recipientProfileId || n.readAt !== null) continue;
      if (upTo !== undefined && n.createdAt.getTime() > upTo.getTime()) continue;
      n.readAt = at;
    }
    return Promise.resolve();
  }

  listReceivedBy(recipientProfileId: string): Promise<Notification[]> {
    return this.list(recipientProfileId, null, Number.MAX_SAFE_INTEGER);
  }

  deleteReceivedBy(recipientProfileId: string): Promise<void> {
    this.items = this.items.filter((n) => n.recipientProfileId !== recipientProfileId);
    return Promise.resolve();
  }

  anonymizeActor(actorProfileId: string, name: string): Promise<void> {
    for (const n of this.items) {
      if (n.actorProfileId === actorProfileId) {
        n.actorProfileId = null;
        n.actorName = name;
      }
    }
    return Promise.resolve();
  }
}
