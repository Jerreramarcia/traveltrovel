import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { AppState } from "react-native";
import { useIsOnline } from "../../sinconexion";
import { syncOutbox } from "./syncOutbox";
import { useProfileId } from "./useOutbox";

/**
 * Envía la cola de cambios de gastos y pagos de la cuenta con sesión: al abrir la app con red, al
 * volver la red y al volver la app a primer plano. No pinta nada. Va dentro de la sesión y de la
 * caché por cuenta (`OfflineProvider`).
 */
export function ExpensesOutboxSync() {
  const queryClient = useQueryClient();
  const profileId = useProfileId();
  const online = useIsOnline();
  useEffect(() => {
    if (profileId === null || !online) return;
    let active = true;
    const sync = () => {
      void syncOutbox(profileId, { queryClient, isActive: () => active });
    };
    sync();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") sync();
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, [profileId, online, queryClient]);
  return null;
}
