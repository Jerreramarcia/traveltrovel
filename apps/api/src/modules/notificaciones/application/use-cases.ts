import { NOTIFICATION_PAGE_SIZE } from "@app/contracts";
import { DomainError } from "@app/shared";
import { decodeCursor, encodeCursor, type Notification } from "../domain/notification.js";
import type { NotificationRepository } from "./notification-repository.js";

export type NotificationDeps = { repo: NotificationRepository; now(): Date };

export type NotificationPage = { items: Notification[]; nextCursor: string | null };

/** Una página de `NOTIFICATION_PAGE_SIZE`, de la más nueva a la más antigua. */
export async function listNotifications(
  deps: NotificationDeps,
  profileId: string,
  rawCursor: string | undefined,
): Promise<NotificationPage> {
  let after = null;
  if (rawCursor !== undefined) {
    after = decodeCursor(rawCursor);
    if (!after) throw new DomainError("INVALID_REQUEST", "Cursor inválido", 400);
  }
  // Se pide uno de más para saber si hay página siguiente.
  const rows = await deps.repo.list(profileId, after, NOTIFICATION_PAGE_SIZE + 1);
  const items = rows.slice(0, NOTIFICATION_PAGE_SIZE);
  const last = items.at(-1);
  return { items, nextCursor: rows.length > items.length && last ? encodeCursor(last) : null };
}

export const unreadCount = (deps: NotificationDeps, profileId: string) =>
  deps.repo.countUnread(profileId);

/** Con `upTo` (el aviso más nuevo que se vio) no se marcan los que llegaron después. */
export const markAllRead = (deps: NotificationDeps, profileId: string, upTo?: Date) =>
  deps.repo.markAllRead(profileId, deps.now(), upTo);
