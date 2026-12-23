import {
  type InfiniteData,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useCallback } from "react";
import type { ApiResult } from "../../lib/apiResult";
import { useSession } from "../identidad";
import {
  getUnreadCount,
  listNotifications,
  markReadUpTo,
  type NotificationPage,
  type UnreadCount,
} from "./api";

/**
 * Claves de la caché de los avisos. Llevan la persona de la sesión: otra cuenta en el mismo
 * teléfono nunca ve los avisos ni el contador de la anterior.
 */
export const notificationsQueryKey = (userId: string | undefined) =>
  ["notificaciones", userId, "lista"] as const;
export const unreadCountQueryKey = (userId: string | undefined) =>
  ["notificaciones", userId, "sin-leer"] as const;

type Pages = InfiniteData<NotificationPage, string | null>;

/** Fallo de una consulta de avisos: lleva el estado HTTP (0 si no hubo respuesta). */
export class NotificationsFailure extends Error {
  readonly status: number;
  constructor(status: number) {
    super(`api: ${String(status)}`);
    this.status = status;
  }
}

function unwrap<T>(result: ApiResult<T>): T {
  if (!result.ok) throw new NotificationsFailure(result.status);
  return result.data;
}

// La primera página va sin cursor.
const FIRST_PAGE: string | null = null;

/** Avisos de la sesión, por páginas: la siguiente se pide con el `nextCursor` de la última. */
export function useNotifications() {
  const { status, session } = useSession();
  return useInfiniteQuery({
    queryKey: notificationsQueryKey(session?.user.id),
    enabled: status === "signedIn",
    initialPageParam: FIRST_PAGE,
    queryFn: async ({ pageParam }): Promise<NotificationPage> =>
      unwrap(await listNotifications(pageParam)),
    getNextPageParam: (last) => last.nextCursor,
  });
}

/**
 * Recarga desde la primera página («deslizar para recargar»): las demás se descartan y se vuelven
 * a pedir al llegar al final, con cursores nuevos.
 */
export function useRefetchNotificationsFromStart() {
  const queryClient = useQueryClient();
  const { session } = useSession();
  const userId = session?.user.id;
  return useCallback(async () => {
    const queryKey = notificationsQueryKey(userId);
    queryClient.setQueryData<Pages>(queryKey, (data) =>
      data === undefined
        ? data
        : { pages: data.pages.slice(0, 1), pageParams: data.pageParams.slice(0, 1) },
    );
    await queryClient.refetchQueries({ queryKey, exact: true });
  }, [queryClient, userId]);
}

/** Número de avisos sin leer (el punto de la campana). */
export function useUnreadCount() {
  const { status, session } = useSession();
  return useQuery({
    queryKey: unreadCountQueryKey(session?.user.id),
    enabled: status === "signedIn",
    queryFn: async (): Promise<UnreadCount> => unwrap(await getUnreadCount()),
  });
}

/**
 * Marca como leídos los avisos hasta `upTo` (el más nuevo que se ha visto). Si va bien, el
 * contador de la caché pasa a 0 y se vuelve a pedir, por si llegó alguno después.
 */
export function useMarkAllRead() {
  const queryClient = useQueryClient();
  const { session } = useSession();
  const userId = session?.user.id;
  return useCallback(
    async (upTo: string) => {
      const queryKey = unreadCountQueryKey(userId);
      // Un contador que se estuviera pidiendo traería el número de antes de marcar.
      await queryClient.cancelQueries({ queryKey });
      const result = await markReadUpTo(upTo);
      if (result.ok) {
        queryClient.setQueryData<UnreadCount>(queryKey, { count: 0 });
        await queryClient.invalidateQueries({ queryKey });
      }
      return result;
    },
    [queryClient, userId],
  );
}
