import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { StateScreen } from "../sistema";
import { useTravelers } from "../grupo";
import { ApiFailure, type Trip, WithTrip } from "../viajes";
import type { Expense } from "./api";
import { useExpense } from "./useExpenses";

/**
 * Pinta `children` con el viaje, el gasto y quién eres tú (`meId`, `undefined` si el grupo no
 * llega). Con «deslizar para recargar» sobre las tres consultas si `refreshable`. Mientras carga
 * o si el gasto falla (o ya no existe), un estado a pantalla completa.
 */
export function WithExpense({
  tripId,
  expenseId,
  refreshable = false,
  children,
}: {
  tripId: string;
  expenseId: string;
  refreshable?: boolean;
  children: (trip: Trip, expense: Expense, meId: string | undefined) => ReactNode;
}) {
  const { t } = useTranslation();
  // Se leen aquí, no dentro de `children`: si el gasto llega antes que el viaje, react-query solo
  // vuelve a pintar por lo que se leyó al pintar este componente (se quedaría en «Cargando…»).
  const { data, error, isError, refetch } = useExpense(tripId, expenseId);
  const travelers = useTravelers(tripId);
  const travelersPending = travelers.isPending;
  const meId = travelers.data?.members.find((member) => member.isMe)?.participantId;
  return (
    <WithTrip tripId={tripId} refreshable={refreshable} alsoRefresh={[refetch, travelers.refetch]}>
      {(trip) => {
        if (data !== undefined && !travelersPending) return children(trip, data, meId);
        if (isError) {
          const status = error instanceof ApiFailure ? error.status : 500;
          return (
            <StateScreen
              kind={status === 0 ? "offline" : "error"}
              message={status === 0 ? undefined : t("gastos.detail.error")}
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
