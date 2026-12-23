import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useSession } from "../../identidad";
import { type OutboxEntry, peekOutbox, readOutbox, subscribeOutbox } from "./outbox";

const EMPTY: OutboxEntry[] = [];

/** Cuenta de la sesión (dueña de la cola), o null sin sesión. */
export function useProfileId(): string | null {
  const { status, session } = useSession();
  return status === "signedIn" ? (session?.user.id ?? null) : null;
}

/** La cola de una cuenta; se vuelve a pintar con cada cambio. Vacía sin cuenta. */
export function useOutbox(profileId: string | null): OutboxEntry[] {
  useEffect(() => {
    if (profileId !== null) void readOutbox(profileId);
  }, [profileId]);
  return useSyncExternalStore(subscribeOutbox, () =>
    profileId === null ? EMPTY : (peekOutbox(profileId) ?? EMPTY),
  );
}

/**
 * Cambios de la cuenta que aún no están en el servidor: los pendientes, los que se están enviando
 * y los que esperan revisión porque no se aceptaron. Un repetido por revisar ya se guardó: no
 * cuenta. Es lo que se pierde al cerrar sesión.
 */
export function useUnsentChanges(): number {
  const entries = useOutbox(useProfileId());
  return entries.filter((entry) => entry.review?.reason !== "duplicate").length;
}

/** Cambios del viaje que esperan a que la persona decida («Cambios por revisar»), en orden. */
export function useReviewEntries(tripId: string): OutboxEntry[] {
  const entries = useOutbox(useProfileId());
  return useMemo(
    () => entries.filter((entry) => entry.tripId === tripId && entry.status === "review"),
    [entries, tripId],
  );
}
