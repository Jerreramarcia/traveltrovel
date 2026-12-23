import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { StateScreen } from "../sistema";
import { useTravelers } from "../grupo";
import { ApiFailure, type Trip, WithTrip } from "../viajes";
import type { Balances } from "./api";
import { useBalances } from "./useExpenses";

/**
 * Pinta `children` con el viaje, sus saldos y quién eres tú (`meId`, `undefined` si el grupo no
 * llega: entonces los textos salen en tercera persona). Con «deslizar para recargar» sobre las tres
 * consultas. Mientras carga o si fallan los saldos, un estado a pantalla completa.
 */
export function WithBalances({
  tripId,
  children,
}: {
  tripId: string;
  children: (trip: Trip, balances: Balances, meId: string | undefined) => ReactNode;
}) {
  const { t } = useTranslation();
  const balances = useBalances(tripId);
  const travelers = useTravelers(tripId);
  const meId = travelers.data?.members.find((member) => member.isMe)?.participantId;
  return (
    <WithTrip tripId={tripId} refreshable alsoRefresh={[balances.refetch, travelers.refetch]}>
      {(trip) => {
        if (balances.data !== undefined && !travelers.isPending) {
          return children(trip, balances.data, meId);
        }
        if (balances.isError) {
          const status = balances.error instanceof ApiFailure ? balances.error.status : 500;
          return (
            <StateScreen
              kind={status === 0 ? "offline" : "error"}
              message={status === 0 ? undefined : t("gastos.balances.error")}
              primary={{
                label: t("state.retry"),
                onPress: () => {
                  void balances.refetch();
                },
              }}
            />
          );
        }
        return <StateScreen kind="loading" />;
      }}
    </WithTrip>
  );
}
