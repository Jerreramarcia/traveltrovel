import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { AppState } from "react-native";
import { useIsOnline } from "../../sinconexion";
import { cancelResume, scheduleResume } from "./resumeSync";
import { syncOutbox } from "./syncOutbox";
import { useProfileId } from "./useOutbox";

/**
 * Envía la cola de cambios de gastos y pagos de la cuenta con sesión: al abrir la app con red, al
 * volver la red, al volver la app a primer plano y, tras un 429, pasado `Retry-After` (o 60 s)
 * mientras siga montado, con red y con la misma sesión. No pinta nada. Va dentro de la sesión y de
 * la caché por cuenta (`OfflineProvider`).
 */
export function ExpensesOutboxSync() {
  const queryClient = useQueryClient();
  const profileId = useProfileId();
  const online = useIsOnline();
  useEffect(() => {
    if (profileId === null || !online) return;
    let active = true;
    const sync = () => {
      void syncOutbox(profileId, { queryClient, isActive: () => active, onRateLimited });
    };
    function onRateLimited(retryAfter: number | undefined) {
      if (!active || profileId === null) return;
      scheduleResume(profileId, queryClient, retryAfter);
    }
    sync();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") sync();
    });
    return () => {
      active = false;
      cancelResume();
      subscription.remove();
    };
  }, [profileId, online, queryClient]);
  return null;
}
