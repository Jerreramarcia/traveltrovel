import { formatMoney } from "@app/shared";
import { Button, spacing } from "@app/ui";
import { useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { FieldError } from "../../ui";
import { useGoBack } from "../../navigation/useGoBack";
import { type Trip, TripScreen } from "../viajes";
import type { Expense } from "./api";
import { expenseKey, useDeleteExpense } from "./useExpenses";
import { WithExpense } from "./WithExpense";

/** «Eliminar gasto» (boceto 116): lo confirma con su descripción y su importe. */
export function DeleteExpenseScreen({ tripId, expenseId }: { tripId: string; expenseId: string }) {
  return (
    <WithExpense tripId={tripId} expenseId={expenseId}>
      {(trip, expense) => <Confirm trip={trip} expense={expense} />}
    </WithExpense>
  );
}

function Confirm({ trip, expense }: { trip: Trip; expense: Expense }) {
  const { t } = useTranslation();
  const router = useRouter();
  const goBack = useGoBack(`/viajes/${trip.id}/gasto/${expense.id}`);
  const remove = useDeleteExpense(trip.id, expense.id, expense.version);
  const queryClient = useQueryClient();
  const deleted = useRef(false);
  // El gasto ya no existe: al salir se quita de la caché para que no quede su detalle.
  useEffect(
    () => () => {
      if (deleted.current) queryClient.removeQueries({ queryKey: expenseKey(trip.id, expense.id) });
    },
    [queryClient, trip.id, expense.id],
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    const result = await remove();
    if (!result.ok) {
      setError(
        result.code === "EXPENSE_CHANGED" ? t("gastos.delete.changed") : t("gastos.delete.error"),
      );
      setBusy(false);
      return;
    }
    deleted.current = true;
    // El detalle del gasto ya no existe: se vuelve a Gastos, saltando lo que haya entre medias.
    router.dismissTo(`/viajes/${trip.id}/gastos`);
  }

  return (
    <TripScreen
      badge="trash"
      badgeTone="danger"
      label={t("gastos.delete.submit")}
      title={t("gastos.delete.question")}
      subtitle={t("gastos.delete.lead", {
        description: expense.description,
        amount: formatMoney(expense.converted),
      })}
      gap={spacing.md}
      footer={
        <>
          {error !== null ? <FieldError message={error} /> : null}
          <Button
            label={t("gastos.delete.submit")}
            loading={busy}
            onPress={() => {
              void submit();
            }}
          />
          <Button
            label={t("gastos.delete.cancel")}
            variant="secondary"
            disabled={busy}
            onPress={() => {
              goBack();
            }}
          />
        </>
      }
    />
  );
}
