import { and, asc, desc, eq, inArray, or, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type { Currency } from "@app/shared";
import type { ExpenseRepository, StoredRates } from "../application/expense-repository.js";
import type { Expense, ExpenseShare, ExpenseTombstone, Settlement } from "../domain/expense.js";
import {
  exchangeRates,
  expenseShares,
  expenses,
  expenseTombstones,
  receiptReads,
  reminders,
  settlements,
} from "./schema.js";

type ExpenseRow = typeof expenses.$inferSelect;
type ShareRow = typeof expenseShares.$inferSelect;
type SettlementRow = typeof settlements.$inferSelect;

/** La base o una transacción de ella: comparten la API (dentro de una, `transaction` abre un savepoint). */
type Database =
  PostgresJsDatabase | Parameters<Parameters<PostgresJsDatabase["transaction"]>[0]>[0];

// Las columnas de categoría, modo y divisa son `text`: los valores válidos los garantiza la aplicación.
const toShare = (row: ShareRow): ExpenseShare => ({
  participantId: row.participantId,
  position: row.position,
  amountMinor: row.amountMinor,
  convertedMinor: row.convertedMinor,
});

const toExpense = (row: ExpenseRow, shares: ShareRow[]): Expense => ({
  id: row.id,
  tripId: row.tripId,
  version: row.version,
  description: row.description,
  category: row.category as Expense["category"],
  amount: { amountMinor: row.amountMinor, currency: row.currency as Currency },
  converted: { amountMinor: row.convertedMinor, currency: row.convertedCurrency as Currency },
  rate: row.rate,
  rateDate: row.rateDate,
  rateSource: row.rateSource as Expense["rateSource"],
  spentAt: row.spentAt,
  paidBy: row.paidBy,
  stopId: row.stopId,
  splitMode: row.splitMode as Expense["splitMode"],
  shares: shares.map(toShare).sort((a, b) => a.position - b.position),
  createdBy: row.createdBy,
  updatedBy: row.updatedBy,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
});

const fromExpense = (e: Expense): typeof expenses.$inferInsert => ({
  id: e.id,
  tripId: e.tripId,
  version: e.version,
  description: e.description,
  category: e.category,
  amountMinor: e.amount.amountMinor,
  currency: e.amount.currency,
  convertedMinor: e.converted.amountMinor,
  convertedCurrency: e.converted.currency,
  rate: e.rate,
  rateDate: e.rateDate,
  rateSource: e.rateSource,
  spentAt: e.spentAt,
  paidBy: e.paidBy,
  stopId: e.stopId,
  splitMode: e.splitMode,
  createdBy: e.createdBy,
  updatedBy: e.updatedBy,
  createdAt: e.createdAt,
  updatedAt: e.updatedAt,
});

const fromShares = (e: Expense): (typeof expenseShares.$inferInsert)[] =>
  e.shares.map((s) => ({
    expenseId: e.id,
    participantId: s.participantId,
    position: s.position,
    amountMinor: s.amountMinor,
    convertedMinor: s.convertedMinor,
  }));

const toSettlement = (row: SettlementRow): Settlement => ({
  id: row.id,
  tripId: row.tripId,
  from: row.fromParticipantId,
  to: row.toParticipantId,
  amount: { amountMinor: row.amountMinor, currency: row.currency as Currency },
  method: row.method as Settlement["method"],
  recordedAt: row.recordedAt,
  createdBy: row.createdBy,
  createdAt: row.createdAt,
});

const fromSettlement = (s: Settlement): typeof settlements.$inferInsert => ({
  id: s.id,
  tripId: s.tripId,
  fromParticipantId: s.from,
  toParticipantId: s.to,
  amountMinor: s.amount.amountMinor,
  currency: s.amount.currency,
  method: s.method,
  recordedAt: s.recordedAt,
  createdBy: s.createdBy,
  createdAt: s.createdAt,
});

export class DrizzleExpenseRepository implements ExpenseRepository {
  constructor(private readonly db: Database) {}

  /** Junta cada gasto con sus partes en una sola consulta más. */
  private async withShares(rows: ExpenseRow[]): Promise<Expense[]> {
    if (rows.length === 0) return [];
    const shareRows = await this.db
      .select()
      .from(expenseShares)
      .where(
        inArray(
          expenseShares.expenseId,
          rows.map((r) => r.id),
        ),
      );
    const byExpense = new Map<string, ShareRow[]>();
    for (const s of shareRows) {
      byExpense.set(s.expenseId, [...(byExpense.get(s.expenseId) ?? []), s]);
    }
    return rows.map((r) => toExpense(r, byExpense.get(r.id) ?? []));
  }

  insertExpense(e: Expense): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      // Si otra petición guarda el mismo id a la vez, esta espera a que acabe y no inserta.
      const inserted = await tx
        .insert(expenses)
        .values(fromExpense(e))
        .onConflictDoNothing({ target: expenses.id })
        .returning({ id: expenses.id });
      if (inserted.length === 0) return false;
      if (e.shares.length > 0) await tx.insert(expenseShares).values(fromShares(e));
      return true;
    });
  }

  updateExpense(e: Expense): Promise<void> {
    return this.db.transaction(async (tx) => {
      await tx.update(expenses).set(fromExpense(e)).where(eq(expenses.id, e.id));
      await tx.delete(expenseShares).where(eq(expenseShares.expenseId, e.id));
      if (e.shares.length > 0) await tx.insert(expenseShares).values(fromShares(e));
    });
  }

  deleteExpense(tombstone: ExpenseTombstone): Promise<void> {
    return this.db.transaction(async (tx) => {
      // Las partes se van en cascada.
      await tx.delete(expenses).where(eq(expenses.id, tombstone.id));
      await tx.insert(expenseTombstones).values(tombstone).onConflictDoNothing();
    });
  }

  async findExpense(id: string, options: { lock?: boolean } = {}): Promise<Expense | null> {
    const query = this.db.select().from(expenses).where(eq(expenses.id, id)).limit(1);
    const rows = await (options.lock ? query.for("update") : query);
    return (await this.withShares(rows))[0] ?? null;
  }

  async findTombstone(id: string): Promise<ExpenseTombstone | null> {
    const rows = await this.db
      .select()
      .from(expenseTombstones)
      .where(eq(expenseTombstones.id, id))
      .limit(1);
    return rows[0] ?? null;
  }

  async forgetDeleter(profileId: string): Promise<void> {
    await this.db
      .update(expenseTombstones)
      .set({ deletedByProfileId: null })
      .where(eq(expenseTombstones.deletedByProfileId, profileId));
  }

  async listExpenses(tripId: string): Promise<Expense[]> {
    const rows = await this.db
      .select()
      .from(expenses)
      .where(eq(expenses.tripId, tripId))
      .orderBy(desc(expenses.spentAt), desc(expenses.createdAt), asc(expenses.id));
    return this.withShares(rows);
  }

  async insertSettlement(s: Settlement): Promise<boolean> {
    const inserted = await this.db
      .insert(settlements)
      .values(fromSettlement(s))
      .onConflictDoNothing({ target: settlements.id })
      .returning({ id: settlements.id });
    return inserted.length > 0;
  }

  async deleteSettlement(id: string): Promise<void> {
    await this.db.delete(settlements).where(eq(settlements.id, id));
  }

  async findSettlement(id: string): Promise<Settlement | null> {
    const rows = await this.db.select().from(settlements).where(eq(settlements.id, id)).limit(1);
    return rows[0] ? toSettlement(rows[0]) : null;
  }

  async listSettlements(tripId: string): Promise<Settlement[]> {
    const rows = await this.db
      .select()
      .from(settlements)
      .where(eq(settlements.tripId, tripId))
      .orderBy(asc(settlements.createdAt), asc(settlements.id));
    return rows.map(toSettlement);
  }

  async hasActivity(tripId: string): Promise<boolean> {
    const found = await this.db.execute<{ found: boolean }>(sql`
      select (
        exists (select 1 from ${expenses} where ${expenses.tripId} = ${tripId})
        or exists (select 1 from ${settlements} where ${settlements.tripId} = ${tripId})
      ) as found
    `);
    return found[0]?.found === true;
  }

  async deleteTripData(tripId: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      // Las partes se van en cascada con sus gastos.
      await tx.delete(expenses).where(eq(expenses.tripId, tripId));
      await tx.delete(expenseTombstones).where(eq(expenseTombstones.tripId, tripId));
      await tx.delete(settlements).where(eq(settlements.tripId, tripId));
      await tx.delete(reminders).where(eq(reminders.tripId, tripId));
    });
  }

  async touchReminder(
    tripId: string,
    debtorId: string,
    creditorId: string,
    now: Date,
    minGapMs: number,
  ): Promise<boolean> {
    const limit = new Date(now.getTime() - minGapMs);
    const rows = await this.db
      .insert(reminders)
      .values({ tripId, debtorId, creditorId, lastSentAt: now })
      .onConflictDoUpdate({
        target: [reminders.tripId, reminders.debtorId, reminders.creditorId],
        set: { lastSentAt: now },
        setWhere: sql`${reminders.lastSentAt} <= ${limit.toISOString()}::timestamptz`,
      })
      .returning({ tripId: reminders.tripId });
    return rows.length > 0;
  }

  async incrementReceiptReads(profileId: string, day: string, limit: number): Promise<boolean> {
    if (limit <= 0) return false;
    const rows = await this.db
      .insert(receiptReads)
      .values({ profileId, day, count: 1 })
      .onConflictDoUpdate({
        target: [receiptReads.profileId, receiptReads.day],
        set: { count: sql`${receiptReads.count} + 1` },
        setWhere: sql`${receiptReads.count} < ${limit}`,
      })
      .returning({ count: receiptReads.count });
    return rows.length > 0;
  }

  async deleteReceiptReads(profileId: string): Promise<void> {
    await this.db.delete(receiptReads).where(eq(receiptReads.profileId, profileId));
  }

  async releaseReceiptRead(profileId: string, day: string): Promise<void> {
    await this.db
      .update(receiptReads)
      .set({ count: sql`${receiptReads.count} - 1` })
      .where(
        and(
          eq(receiptReads.profileId, profileId),
          eq(receiptReads.day, day),
          sql`${receiptReads.count} > 0`,
        ),
      );
  }

  async getRates(date: string): Promise<StoredRates | null> {
    const rows = await this.db
      .select()
      .from(exchangeRates)
      .where(eq(exchangeRates.date, date))
      .limit(1);
    return rows[0] ? { rates: rows[0].rates, publishedDate: rows[0].publishedDate } : null;
  }

  async putRates(
    date: string,
    rates: Record<string, string>,
    publishedDate: string,
  ): Promise<void> {
    await this.db
      .insert(exchangeRates)
      .values({ date, rates, publishedDate })
      .onConflictDoUpdate({ target: exchangeRates.date, set: { rates, publishedDate } });
  }

  async listForParticipant(
    participantIds: string[],
  ): Promise<{ expenses: Expense[]; settlements: Settlement[] }> {
    if (participantIds.length === 0) return { expenses: [], settlements: [] };
    const expenseRows = await this.db
      .select()
      .from(expenses)
      .where(
        or(
          inArray(expenses.paidBy, participantIds),
          sql`exists (select 1 from ${expenseShares} where ${expenseShares.expenseId} = ${expenses.id} and ${inArray(expenseShares.participantId, participantIds)})`,
        ),
      )
      .orderBy(desc(expenses.spentAt), desc(expenses.createdAt), asc(expenses.id));
    const settlementRows = await this.db
      .select()
      .from(settlements)
      .where(
        or(
          inArray(settlements.fromParticipantId, participantIds),
          inArray(settlements.toParticipantId, participantIds),
        ),
      )
      .orderBy(asc(settlements.createdAt), asc(settlements.id));
    return {
      expenses: await this.withShares(expenseRows),
      settlements: settlementRows.map(toSettlement),
    };
  }

  withTransaction<T>(fn: (repo: ExpenseRepository) => Promise<T>): Promise<T> {
    return this.db.transaction((tx) => fn(new DrizzleExpenseRepository(tx)));
  }
}
