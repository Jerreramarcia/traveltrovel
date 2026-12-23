import {
  createExpenseRoute,
  createSettlementRoute,
  deleteExpenseRoute,
  deleteSettlementRoute,
  getBalancesRoute,
  getExpenseRoute,
  getExpensesSummaryRoute,
  getExpensesTextRoute,
  getTripRatesRoute,
  listExpensesRoute,
  readReceiptRoute,
  remindDebtRoute,
  updateExpenseRoute,
  type Balances,
  type Expense as ExpenseResponse,
  type ExpenseInput as ExpenseBody,
  type ExpenseUpdateInput as ExpenseUpdateBody,
  type Settlement as SettlementResponse,
  type SettlementInput as SettlementBody,
} from "@app/contracts";
import { DomainError } from "@app/shared";
import type { OpenAPIHono } from "@hono/zod-openapi";
import type { DataExportRegistry } from "../../../platform/data-export.js";
import type { EventBus } from "../../../platform/events.js";
import type { Logger } from "../../../platform/observability.js";
import type { RateLimiter } from "../../../platform/rate-limit.js";
import { currentProfile } from "../../perfil/index.js";
import type { ExchangeRates } from "../application/exchange-rates.js";
import { registerExpenseExport } from "../application/export.js";
import {
  createExpense,
  deleteExpense,
  getExpense,
  listExpenses,
  updateExpense,
  type ExpenseDeps,
  type ExpenseInput,
  type ExpenseView,
} from "../application/expense-use-cases.js";
import type { ExpenseRepository } from "../application/expense-repository.js";
import type { ReceiptOcr } from "../application/receipt-ocr.js";
import { readReceipt } from "../application/receipt-use-cases.js";
import {
  recordSettlement,
  remind,
  undoSettlement,
  type SettlementInput,
  type SettlementView,
} from "../application/settlement-use-cases.js";
import { getTripRates } from "../application/trip-rates.js";
import { getBalances, getSummary, summaryText, type BalancesView } from "../application/summary.js";
import { handleAccountDeleted, type AccountDeletedEvent } from "../application/account-deleted.js";
import { handleTripDeleted, type TripDeletedEvent } from "../application/trip-deleted.js";
import type { TripParticipants } from "../application/trip-participants.js";

/**
 * Límites de `gastos`, por perfil. Cada uno debe escalar (`scaledLimit`) a un binding de
 * `RATE_LIMIT_BINDINGS`: 30 y 5 por 60 s ya existen.
 * - `expenseWritePerProfile`: crear, editar y borrar gastos, registrar y deshacer pagos, y el
 *   resumen en texto (comparten el cupo).
 * - `remindPerProfile`: recordar un pago (además de la regla de uno al día por deuda).
 * - `receiptPerProfile`: leer un ticket por minuto como mucho 5 veces (el tope diario es el
 *   contador `RECEIPT_READS_PER_DAY`, en base de datos: Workers Rate Limiting no llega a un día).
 * - `ratesPerProfile`: los tipos para el móvil; los de hoy no se guardan y cada lectura puede
 *   llegar al proveedor.
 */
export const GASTOS_RATE_POLICIES = {
  expenseWritePerProfile: { limit: 30, windowSeconds: 60 },
  remindPerProfile: { limit: 5, windowSeconds: 60 },
  receiptPerProfile: { limit: 5, windowSeconds: 60 },
  ratesPerProfile: { limit: 30, windowSeconds: 60 },
} as const;

export type GastosRoutesDeps = {
  repo: ExpenseRepository;
  /** Personas y viaje (lo implementa `app.ts` sobre `grupo` y `viajes`). */
  participants: TripParticipants;
  rates: ExchangeRates;
  /** Lector de tickets (Workers AI en producción). */
  receiptOcr: ReceiptOcr;
  /** Lecturas de ticket por perfil y día (`RECEIPT_READS_PER_DAY`). */
  receiptReadsPerDay: number;
  events: EventBus;
  /** Aquí registra `gastos` su sección de la descarga de datos. */
  dataExport: DataExportRegistry;
  /** Para los fallos de los suscriptores, que nunca se propagan. */
  logger: Pick<Logger, "error">;
  rateLimiter: RateLimiter;
  newId(): string;
  now(): Date;
};

const expenseOf = (e: ExpenseView): ExpenseResponse => ({
  ...e,
  spentAt: e.spentAt.toISOString(),
  createdAt: e.createdAt.toISOString(),
  updatedAt: e.updatedAt.toISOString(),
});

const settlementOf = (s: SettlementView): SettlementResponse => ({
  ...s,
  recordedAt: s.recordedAt.toISOString(),
  createdAt: s.createdAt.toISOString(),
});

const balancesOf = (b: BalancesView): Balances => ({
  ...b,
  settlements: b.settlements.map(settlementOf),
});

const inputOf = (body: ExpenseBody | ExpenseUpdateBody): ExpenseInput => ({
  description: body.description,
  category: body.category,
  amount: body.amount,
  spentAt: new Date(body.spentAt),
  paidBy: body.paidBy,
  stopId: body.stopId,
  split: body.split,
  ...(body.chargedMinor === undefined ? {} : { chargedMinor: body.chargedMinor }),
  ...("id" in body && body.id !== undefined ? { id: body.id } : {}),
});

const settlementInputOf = (body: SettlementBody): SettlementInput => ({
  from: body.from,
  to: body.to,
  amountMinor: body.amountMinor,
  method: body.method,
  ...(body.id === undefined ? {} : { id: body.id }),
  ...(body.recordedAt === undefined ? {} : { recordedAt: new Date(body.recordedAt) }),
});

/**
 * Las rutas de `gastos`. Van detrás de `registerViajesRoutes`: su middleware de `/v1/viajes/*`
 * ya deja la sesión y el perfil.
 */
export function registerGastosRoutes(app: OpenAPIHono, deps: GastosRoutesDeps): void {
  const useCaseDeps: ExpenseDeps = {
    repo: deps.repo,
    participants: deps.participants,
    rates: deps.rates,
    events: deps.events,
    newId: () => deps.newId(),
    now: () => deps.now(),
  };

  registerExpenseExport(deps.dataExport, { repo: deps.repo, participants: deps.participants });

  // El bus es síncrono y un error convertiría en un 500 una escritura ya confirmada.
  deps.events.subscribe<TripDeletedEvent>("viajes.TripDeleted", async (event) => {
    try {
      await handleTripDeleted(deps.repo, event);
    } catch (error) {
      deps.logger.error("gastos: TripDeleted handler failed", {
        name: error instanceof Error ? error.name : typeof error,
      });
    }
  });

  deps.events.subscribe<AccountDeletedEvent>("identidad.AccountDeleted", async (event) => {
    try {
      await handleAccountDeleted(deps.repo, event);
    } catch (error) {
      deps.logger.error("gastos: AccountDeleted handler failed", {
        name: error instanceof Error ? error.name : typeof error,
      });
    }
  });

  async function allow(
    key: string,
    policy: { limit: number; windowSeconds: number },
  ): Promise<void> {
    const { allowed } = await deps.rateLimiter.hit(key, policy.limit, policy.windowSeconds);
    if (!allowed) throw new DomainError("RATE_LIMITED", "Demasiadas peticiones", 429);
  }
  const allowWrite = (profileId: string) =>
    allow(`gastos:escribir:${profileId}`, GASTOS_RATE_POLICIES.expenseWritePerProfile);

  // Las rutas fijas (`lista`, `resumen-texto`) van antes que `{expenseId}`.
  app.openapi(getExpensesSummaryRoute, async (c) => {
    const { tripId } = c.req.valid("param");
    const { tz } = c.req.valid("query");
    const s = await getSummary(useCaseDeps, currentProfile(c).id, tripId, tz);
    return c.json({ ...s, recent: s.recent.map(expenseOf) }, 200);
  });

  app.openapi(listExpensesRoute, async (c) => {
    const { tripId } = c.req.valid("param");
    const expenses = await listExpenses(useCaseDeps, currentProfile(c).id, tripId);
    return c.json({ expenses: expenses.map(expenseOf) }, 200);
  });

  app.openapi(getExpensesTextRoute, async (c) => {
    const { tripId } = c.req.valid("param");
    const profileId = currentProfile(c).id;
    await allowWrite(profileId);
    return c.json({ text: await summaryText(useCaseDeps, profileId, tripId) }, 200);
  });

  app.openapi(createExpenseRoute, async (c) => {
    const { tripId } = c.req.valid("param");
    const profileId = currentProfile(c).id;
    await allowWrite(profileId);
    const created = await createExpense(
      useCaseDeps,
      profileId,
      tripId,
      inputOf(c.req.valid("json")),
    );
    return c.json({ ...expenseOf(created), possibleDuplicateOf: created.possibleDuplicateOf }, 201);
  });

  app.openapi(getExpenseRoute, async (c) => {
    const { tripId, expenseId } = c.req.valid("param");
    return c.json(
      expenseOf(await getExpense(useCaseDeps, currentProfile(c).id, tripId, expenseId)),
      200,
    );
  });

  app.openapi(updateExpenseRoute, async (c) => {
    const { tripId, expenseId } = c.req.valid("param");
    const profileId = currentProfile(c).id;
    await allowWrite(profileId);
    const body = c.req.valid("json");
    const updated = await updateExpense(
      useCaseDeps,
      profileId,
      tripId,
      expenseId,
      inputOf(body),
      body.baseVersion,
    );
    return c.json(expenseOf(updated), 200);
  });

  app.openapi(deleteExpenseRoute, async (c) => {
    const { tripId, expenseId } = c.req.valid("param");
    const profileId = currentProfile(c).id;
    await allowWrite(profileId);
    const { baseVersion } = c.req.valid("query");
    await deleteExpense(useCaseDeps, profileId, tripId, expenseId, baseVersion);
    return c.body(null, 204);
  });

  app.openapi(readReceiptRoute, async (c) => {
    const { tripId } = c.req.valid("param");
    const profileId = currentProfile(c).id;
    await allow(`gastos:tickets:${profileId}`, GASTOS_RATE_POLICIES.receiptPerProfile);
    const reading = await readReceipt(
      {
        repo: deps.repo,
        participants: deps.participants,
        ocr: deps.receiptOcr,
        dailyLimit: deps.receiptReadsPerDay,
        now: () => deps.now(),
      },
      profileId,
      tripId,
      c.req.valid("json"),
    );
    return c.json(reading, 200);
  });

  app.openapi(getBalancesRoute, async (c) => {
    const { tripId } = c.req.valid("param");
    return c.json(balancesOf(await getBalances(useCaseDeps, currentProfile(c).id, tripId)), 200);
  });

  app.openapi(createSettlementRoute, async (c) => {
    const { tripId } = c.req.valid("param");
    const profileId = currentProfile(c).id;
    await allowWrite(profileId);
    const created = await recordSettlement(
      useCaseDeps,
      profileId,
      tripId,
      settlementInputOf(c.req.valid("json")),
    );
    return c.json(
      { ...settlementOf(created), possibleDuplicateOf: created.possibleDuplicateOf },
      201,
    );
  });

  app.openapi(deleteSettlementRoute, async (c) => {
    const { tripId, settlementId } = c.req.valid("param");
    const profileId = currentProfile(c).id;
    await allowWrite(profileId);
    await undoSettlement(useCaseDeps, profileId, tripId, settlementId);
    return c.body(null, 204);
  });

  app.openapi(getTripRatesRoute, async (c) => {
    const { tripId } = c.req.valid("param");
    const profileId = currentProfile(c).id;
    await allow(`gastos:tipos:${profileId}`, GASTOS_RATE_POLICIES.ratesPerProfile);
    return c.json(await getTripRates(useCaseDeps, profileId, tripId), 200);
  });

  app.openapi(remindDebtRoute, async (c) => {
    const { tripId } = c.req.valid("param");
    const profileId = currentProfile(c).id;
    await allow(`gastos:recordar:${profileId}`, GASTOS_RATE_POLICIES.remindPerProfile);
    await remind(useCaseDeps, profileId, tripId, c.req.valid("json"));
    return c.body(null, 204);
  });
}
