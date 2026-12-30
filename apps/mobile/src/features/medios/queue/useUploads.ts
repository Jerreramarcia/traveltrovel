import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useSession } from "../../identidad";
import {
  inScope,
  listUploads,
  peekUploads,
  subscribeUploads,
  type UploadEntry,
  type UploadScope,
  type UploadsState,
  visibleUploads,
} from "./uploadQueue";

/** Cuenta de la sesión (dueña de la cola), o null sin sesión. */
export function useUploadsProfileId(): string | null {
  const { status, session } = useSession();
  return status === "signedIn" ? (session?.user.id ?? null) : null;
}

const EMPTY: UploadsState = { entries: [], waitUntil: null };

/** La cola de la cuenta con sesión; se vuelve a pintar con cada cambio. Vacía sin cuenta. */
function useUploadsState(profileId: string | null): UploadsState {
  useEffect(() => {
    if (profileId !== null) void listUploads(profileId);
  }, [profileId]);
  return useSyncExternalStore(subscribeUploads, () =>
    profileId === null ? EMPTY : (peekUploads(profileId) ?? EMPTY),
  );
}

export type UploadsSummary = {
  items: UploadEntry[];
  total: number;
  done: number;
  failed: number;
  /** Tras un 429, hasta cuándo espera la cola (ms), o null. */
  waitUntil: number | null;
};

/** Las subidas de un viaje o del borrador de un plan, con sus cuentas, para las pantallas. */
export function useUploads(scope: UploadScope): UploadsSummary {
  const { entries, waitUntil } = useUploadsState(useUploadsProfileId());
  // `scope` cambia de objeto en cada pintada: cuenta lo que dice, no su identidad.
  const tripId = "tripId" in scope ? scope.tripId : null;
  const planId = "planId" in scope ? scope.planId : null;
  return useMemo(() => {
    const current: UploadScope = tripId !== null ? { tripId } : { planId: planId ?? "" };
    const items = entries.filter((entry) => inScope(entry, current));
    return {
      items,
      total: items.length,
      done: items.filter((entry) => entry.status === "done").length,
      failed: items.filter((entry) => entry.status === "failed").length,
      waitUntil,
    };
  }, [entries, waitUntil, tripId, planId]);
}

/** Lo que la cuenta aún no ha subido, en cola o fallado: cerrar sesión lo perdería. */
export function useUnsentUploads(): number {
  const { entries } = useUploadsState(useUploadsProfileId());
  return visibleUploads(entries).filter((entry) => entry.status !== "done").length;
}
