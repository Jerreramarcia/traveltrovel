import { OnlineOnlyCard, retryNetwork, SavedRow } from "../features/sinconexion";
import type { TodayOffline } from "../features/viajes";

/** «Hoy» sin red (boceto SinConexion), con las piezas de `sinconexion`. */
export const todayOffline: TodayOffline = {
  savedRow: (stop) => <SavedRow key={stop.id} time={stop.time} title={stop.name} />,
  onlineOnly: <OnlineOnlyCard />,
  onRetry: () => {
    void retryNetwork();
  },
};
