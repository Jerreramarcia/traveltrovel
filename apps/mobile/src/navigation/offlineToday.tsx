import { colors, Icon, iconSize } from "@app/ui";
import { useTranslation } from "react-i18next";
import { OnlineOnlyCard, OnlineOnlyLine, retryNetwork, SavedRow } from "../features/sinconexion";
import type { TodayOffline } from "../features/viajes";

/** «Los gastos que añadas se sincronizarán al volver.» (la cola de gastos, `gastos`). */
function ExpensesSyncLine() {
  const { t } = useTranslation();
  return (
    <OnlineOnlyLine icon={<Icon name="card" size={iconSize.row} color={colors.accent} />}>
      {t("sinconexion.onlineOnly.expenses")}
    </OnlineOnlyLine>
  );
}

/** «Hoy» sin red (boceto SinConexion), con las piezas de `sinconexion`. */
export const todayOffline: TodayOffline = {
  savedRow: (stop) => <SavedRow key={stop.id} time={stop.time} title={stop.name} />,
  onlineOnly: (
    <OnlineOnlyCard>
      <ExpensesSyncLine />
    </OnlineOnlyCard>
  ),
  onRetry: () => {
    void retryNetwork();
  },
};
