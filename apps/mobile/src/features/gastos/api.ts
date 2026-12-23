import type { paths } from "@app/contracts/client";
import { getApiClient } from "../../lib/api";
import { guarded } from "../../lib/apiResult";

// Llamadas de gastos, saldos y pagos de un viaje. Ninguna lanza: devuelven `ApiResult`. Nunca se
// registra lo que viaja (importes, nombres, textos del resumen).

type Json<T> = T extends { content: { "application/json": infer B } } ? B : never;

export type ExpensesSummary = Json<paths["/v1/viajes/{tripId}/gastos"]["get"]["responses"][200]>;
export type Expense = ExpensesSummary["recent"][number];
export type ExpenseCategory = Expense["category"];
export type Balances = Json<paths["/v1/viajes/{tripId}/saldos"]["get"]["responses"][200]>;
export type ExpenseList = Json<paths["/v1/viajes/{tripId}/gastos/lista"]["get"]["responses"][200]>;
export type TripRates = Json<paths["/v1/viajes/{tripId}/tipos"]["get"]["responses"][200]>;
export type BalancePerson = Balances["people"][number];
export type Transfer = Balances["transfers"][number];
export type Settlement = Balances["settlements"][number];
export type SettlementInput = NonNullable<
  paths["/v1/viajes/{tripId}/pagos"]["post"]["requestBody"]
>["content"]["application/json"];
export type SettlementMethod = SettlementInput["method"];
export type ReminderInput = NonNullable<
  paths["/v1/viajes/{tripId}/saldos/recordar"]["post"]["requestBody"]
>["content"]["application/json"];

const tripParams = (tripId: string) => ({ params: { path: { tripId } } });

/** `tz` es la zona del móvil: la API la valida y con ella cuenta qué gastos son de «hoy». */
export const getExpensesSummary = async (tripId: string, tz: string) =>
  await guarded(
    async () =>
      await getApiClient().GET("/v1/viajes/{tripId}/gastos", {
        params: { path: { tripId }, query: { tz } },
      }),
  );

export const getBalances = async (tripId: string) =>
  await guarded(
    async () => await getApiClient().GET("/v1/viajes/{tripId}/saldos", tripParams(tripId)),
  );

/** Todos los gastos del viaje, del más reciente (para calcular sin red). */
export const getExpensesList = async (tripId: string) =>
  await guarded(
    async () => await getApiClient().GET("/v1/viajes/{tripId}/gastos/lista", tripParams(tripId)),
  );

/** Tipos de cambio al viaje (para gastos en otra divisa sin red). 503 `RATES_UNAVAILABLE`. */
export const getTripRates = async (tripId: string) =>
  await guarded(
    async () => await getApiClient().GET("/v1/viajes/{tripId}/tipos", tripParams(tripId)),
  );

/** Texto para compartir: total, lo de cada uno y quién paga a quién. */
export const getExpensesText = async (tripId: string) =>
  await guarded(
    async () =>
      await getApiClient().GET("/v1/viajes/{tripId}/gastos/resumen-texto", tripParams(tripId)),
  );

export const createSettlement = async (tripId: string, body: SettlementInput) =>
  await guarded(
    async () =>
      await getApiClient().POST("/v1/viajes/{tripId}/pagos", { ...tripParams(tripId), body }),
  );

export const deleteSettlement = async (tripId: string, settlementId: string) =>
  await guarded<undefined>(
    async () =>
      await getApiClient().DELETE("/v1/viajes/{tripId}/pagos/{settlementId}", {
        params: { path: { tripId, settlementId } },
      }),
  );

/** 429 `REMINDER_TOO_SOON`: ya se recordó esta deuda en las últimas 24 h. */
export const remindDebt = async (tripId: string, body: ReminderInput) =>
  await guarded<undefined>(
    async () =>
      await getApiClient().POST("/v1/viajes/{tripId}/saldos/recordar", {
        ...tripParams(tripId),
        body,
      }),
  );

export type ExpenseInput = NonNullable<
  paths["/v1/viajes/{tripId}/gastos"]["post"]["requestBody"]
>["content"]["application/json"];
export type ExpenseUpdateInput = NonNullable<
  paths["/v1/viajes/{tripId}/gastos/{expenseId}"]["put"]["requestBody"]
>["content"]["application/json"];
/** Lo leído de un ticket: precarga el formulario de gasto. */
export type ReceiptReading = Json<paths["/v1/viajes/{tripId}/tickets"]["post"]["responses"][200]>;

const expenseParams = (tripId: string, expenseId: string) => ({
  params: { path: { tripId, expenseId } },
});

export const getExpense = async (tripId: string, expenseId: string) =>
  await guarded(
    async () =>
      await getApiClient().GET(
        "/v1/viajes/{tripId}/gastos/{expenseId}",
        expenseParams(tripId, expenseId),
      ),
  );

/** 422 `SPLIT_MISMATCH` o `PARTICIPANT_NOT_ACTIVE`; 503 `RATES_UNAVAILABLE`. */
export const createExpense = async (tripId: string, body: ExpenseInput) =>
  await guarded(
    async () =>
      await getApiClient().POST("/v1/viajes/{tripId}/gastos", { ...tripParams(tripId), body }),
  );

/** Con `baseVersion`: 409 `EXPENSE_CHANGED` (con `details.current`) si otra persona lo cambió; 410
 * `EXPENSE_DELETED` (con `details.deletedBy`) si lo borró. */
export const updateExpense = async (tripId: string, expenseId: string, body: ExpenseUpdateInput) =>
  await guarded(
    async () =>
      await getApiClient().PUT("/v1/viajes/{tripId}/gastos/{expenseId}", {
        ...expenseParams(tripId, expenseId),
        body,
      }),
  );

/** Como editar: 409 `EXPENSE_CHANGED` o 410 `EXPENSE_DELETED` si no coincide `baseVersion`. */
export const deleteExpense = async (tripId: string, expenseId: string, baseVersion?: number) =>
  await guarded<undefined>(
    async () =>
      await getApiClient().DELETE("/v1/viajes/{tripId}/gastos/{expenseId}", {
        params: {
          path: { tripId, expenseId },
          ...(baseVersion === undefined ? {} : { query: { baseVersion } }),
        },
      }),
  );

export type ReceiptInput = NonNullable<
  paths["/v1/viajes/{tripId}/tickets"]["post"]["requestBody"]
>["content"]["application/json"];

/**
 * Lee un ticket. Nunca se registra ni se guarda la imagen. 422 `RECEIPT_UNREADABLE`, 429
 * `RECEIPT_LIMIT`; un fallo del proveedor llega como 503.
 */
export const readReceipt = async (tripId: string, body: ReceiptInput) =>
  await guarded(
    async () =>
      await getApiClient().POST("/v1/viajes/{tripId}/tickets", { ...tripParams(tripId), body }),
  );
