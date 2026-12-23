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
  const expense = useExpense(tripId, expenseId);
  const travelers = useTravelers(tripId);
  const meId = travelers.data?.members.find((member) => member.isMe)?.participantId;
  return (
    <WithTrip
      tripId={tripId}
      refreshable={refreshable}
      alsoRefresh={[expense.refetch, travelers.refetch]}
    >
      {(trip) => {
        if (expense.data !== undefined && !travelers.isPending) {
          return children(trip, expense.data, meId);
        }
        if (expense.isError) {
          const status = expense.error instanceof ApiFailure ? expense.error.status : 500;
          return (
            <StateScreen
              kind={status === 0 ? "offline" : "error"}
              message={status === 0 ? undefined : t("gastos.detail.error")}
              primary={{
                label: t("state.retry"),
                onPress: () => {
                  void expense.refetch();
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
