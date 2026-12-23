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
  /** `pendingCount`: cambios sin enviar del viaje (los saldos son provisionales si hay alguno). */
  children: (
    trip: Trip,
    balances: Balances,
    meId: string | undefined,
    pendingCount: number,
  ) => ReactNode;
}) {
  const { t } = useTranslation();
  // Se leen aquí, no dentro de `children` (como en `WithExpense`): si los saldos llegan antes que
  // el viaje, react-query solo vuelve a pintar por lo que se leyó al pintar este componente.
  const { data, error, isError, refetch, pendingCount } = useBalances(tripId);
  const travelers = useTravelers(tripId);
  const travelersPending = travelers.isPending;
  const meId = travelers.data?.members.find((member) => member.isMe)?.participantId;
  return (
    <WithTrip tripId={tripId} refreshable alsoRefresh={[refetch, travelers.refetch]}>
      {(trip) => {
        if (data !== undefined && !travelersPending) {
          return children(trip, data, meId, pendingCount);
        }
        if (isError) {
          const status = error instanceof ApiFailure ? error.status : 500;
          return (
            <StateScreen
              kind={status === 0 ? "offline" : "error"}
              message={status === 0 ? undefined : t("gastos.balances.error")}
              primary={{
                label: t("state.retry"),
                onPress: () => {
                  void refetch();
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
