import { type QueryClient, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import type { ApiResult } from "../../lib/apiResult";
import { useSession } from "../identidad";
import { ApiFailure } from "../viajes";
import {
  type Balances,
  createExpense,
  createSettlement,
  deleteExpense,
  deleteSettlement,
  type Expense,
  type ExpenseInput,
  type ExpensesSummary,
  getBalances,
  getExpense,
  getExpensesSummary,
  getExpensesText,
  remindDebt,
  type ReminderInput,
  type SettlementInput,
  updateExpense,
} from "./api";

/** Claves de la caché de los gastos de un viaje. */
export const expensesSummaryKey = (tripId: string) => ["gastos", tripId, "resumen"] as const;
export const expensesListKey = (tripId: string) => ["gastos", tripId, "lista"] as const;
export const expenseKey = (tripId: string, expenseId: string) =>
  ["gastos", tripId, "gasto", expenseId] as const;
export const balancesKey = (tripId: string) => ["gastos", tripId, "saldos"] as const;

function unwrap<T>(result: ApiResult<T>): T {
  if (!result.ok) throw new ApiFailure(result);
  return result.data;
}

/**
 * Invalida el resumen, la lista y los saldos de un viaje: cualquier gasto o pago nuevo, editado o
 * eliminado los cambia a todos.
 */
export async function invalidateTripExpenses(
  queryClient: QueryClient,
  tripId: string,
): Promise<void> {
  await queryClient.invalidateQueries({ queryKey: ["gastos", tripId] });
}

/** Zona IANA del móvil, con la que la API cuenta lo gastado «hoy» (`UTC` si no la da). */
export const deviceTimeZone = (): string =>
  Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

export function useExpensesSummary(tripId: string) {
  const { status } = useSession();
  return useQuery({
    queryKey: expensesSummaryKey(tripId),
    enabled: status === "signedIn",
    queryFn: async (): Promise<ExpensesSummary> =>
      unwrap(await getExpensesSummary(tripId, deviceTimeZone())),
  });
}

export function useBalances(tripId: string) {
  const { status } = useSession();
  return useQuery({
    queryKey: balancesKey(tripId),
    enabled: status === "signedIn",
    queryFn: async (): Promise<Balances> => unwrap(await getBalances(tripId)),
  });
}

export function useExpense(tripId: string, expenseId: string) {
  const { status } = useSession();
  return useQuery({
    queryKey: expenseKey(tripId, expenseId),
    enabled: status === "signedIn",
    queryFn: async (): Promise<Expense> => unwrap(await getExpense(tripId, expenseId)),
  });
}

/** Ejecuta una llamada y, si va bien, invalida los gastos del viaje. */
function useExpensesMutation<Args extends unknown[], T>(
  tripId: string,
  call: (...args: Args) => Promise<ApiResult<T>>,
) {
  const queryClient = useQueryClient();
  return useCallback(
    async (...args: Args) => {
      const result = await call(...args);
      if (result.ok) await invalidateTripExpenses(queryClient, tripId);
      return result;
    },
    [queryClient, tripId, call],
  );
}

export function useCreateExpense(tripId: string) {
  const call = useCallback(
    async (body: ExpenseInput) => await createExpense(tripId, body),
    [tripId],
  );
  return useExpensesMutation(tripId, call);
}

export function useUpdateExpense(tripId: string, expenseId: string) {
  const call = useCallback(
    async (body: ExpenseInput) => await updateExpense(tripId, expenseId, body),
    [tripId, expenseId],
  );
  return useExpensesMutation(tripId, call);
}

/**
 * Elimina el gasto e invalida el resto de los gastos del viaje. La consulta del propio gasto no se
 * recarga (daría 404 y pintaría un error); quien lo borra la quita de la caché al salir.
 */
export function useDeleteExpense(tripId: string, expenseId: string) {
  const queryClient = useQueryClient();
  return useCallback(async () => {
    const result = await deleteExpense(tripId, expenseId);
    if (result.ok) {
      await queryClient.invalidateQueries({
        queryKey: ["gastos", tripId],
        predicate: (query) => query.queryKey[3] !== expenseId,
      });
    }
    return result;
  }, [queryClient, tripId, expenseId]);
}

export function useCreateSettlement(tripId: string) {
  const call = useCallback(
    async (body: SettlementInput) => await createSettlement(tripId, body),
    [tripId],
  );
  return useExpensesMutation(tripId, call);
}

export function useDeleteSettlement(tripId: string) {
  const call = useCallback(
    async (settlementId: string) => await deleteSettlement(tripId, settlementId),
    [tripId],
  );
  return useExpensesMutation(tripId, call);
}

/** Recordar no cambia ningún saldo: no invalida nada. */
export function useRemindDebt(tripId: string) {
  return useCallback(async (body: ReminderInput) => await remindDebt(tripId, body), [tripId]);
}

/** Texto del resumen para compartir (se pide al pulsar «Exportar», no se guarda). */
export function useExpensesText(tripId: string) {
  return useCallback(async () => await getExpensesText(tripId), [tripId]);
}
