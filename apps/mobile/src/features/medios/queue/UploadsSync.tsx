import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { AppState } from "react-native";
import { useIsOnline } from "../../sinconexion";
import { cancelUploadsResume, startUploadsSync } from "./syncUploads";
import { subscribeEnqueued } from "./uploadQueue";
import { useUploadsProfileId } from "./useUploads";

/**
 * Envía la cola de subidas de la cuenta con sesión: al abrir la app con red, al volver la red, al
 * volver la app a primer plano, al encolar algo nuevo y, mientras siga montado, con red y con la misma
 * sesión, sola: tras un 429 pasado `Retry-After` (o 60 s) y tras un fallo pasajero con esperas que
 * crecen. No pinta nada. Va dentro de la sesión y de la caché por
 * cuenta (`OfflineProvider`), junto a `ExpensesOutboxSync`.
 */
export function UploadsSync() {
  const queryClient = useQueryClient();
  const profileId = useUploadsProfileId();
  const online = useIsOnline();
  useEffect(() => {
    if (profileId === null || !online) return;
    let active = true;
    const isActive = () => active;
    const sync = () => {
      void startUploadsSync(profileId, queryClient, isActive);
    };
    sync();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") sync();
    });
    // Lo que se encola con la app abierta se sube ya.
    const unsubscribe = subscribeEnqueued((owner) => {
      if (owner === profileId) sync();
    });
    return () => {
      active = false;
      cancelUploadsResume();
      subscription.remove();
      unsubscribe();
    };
  }, [profileId, online, queryClient]);
  return null;
}
