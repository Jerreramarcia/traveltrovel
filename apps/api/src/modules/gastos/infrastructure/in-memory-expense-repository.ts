import type { Expense, ExpenseTombstone, Settlement } from "../domain/expense.js";
import type { ExpenseRepository, StoredRates } from "../application/expense-repository.js";

type State = {
  expenses: Map<string, Expense>;
  settlements: Map<string, Settlement>;
  tombstones: Map<string, ExpenseTombstone>;
  rates: Map<string, StoredRates>;
  reminders: Map<string, Date>;
  receiptReads: Map<string, number>;
};

const copyExpense = (e: Expense): Expense => ({
  ...e,
  amount: { ...e.amount },
  converted: { ...e.converted },
  shares: e.shares.map((s) => ({ ...s })),
});

const copySettlement = (s: Settlement): Settlement => ({ ...s, amount: { ...s.amount } });

const emptyState = (): State => ({
  expenses: new Map(),
  settlements: new Map(),
  tombstones: new Map(),
  rates: new Map(),
  reminders: new Map(),
  receiptReads: new Map(),
});

export class InMemoryExpenseRepository implements ExpenseRepository {
  private state: State = emptyState();

  insertExpense(e: Expense): Promise<boolean> {
    if (this.state.expenses.has(e.id)) return Promise.resolve(false);
    this.state.expenses.set(e.id, copyExpense(e));
    return Promise.resolve(true);
  }

  updateExpense(e: Expense): Promise<void> {
    this.state.expenses.set(e.id, copyExpense(e));
    return Promise.resolve();
  }

  deleteExpense(tombstone: ExpenseTombstone): Promise<void> {
    this.state.expenses.delete(tombstone.id);
    if (!this.state.tombstones.has(tombstone.id)) {
      this.state.tombstones.set(tombstone.id, { ...tombstone });
    }
    return Promise.resolve();
  }

  /** En memoria las transacciones ya van de una en una: `lock` no hace falta. */
  findExpense(id: string): Promise<Expense | null> {
    const found = this.state.expenses.get(id);
    return Promise.resolve(found ? copyExpense(found) : null);
  }

  findTombstone(id: string): Promise<ExpenseTombstone | null> {
    const found = this.state.tombstones.get(id);
    return Promise.resolve(found ? { ...found } : null);
  }

  forgetDeleter(profileId: string): Promise<void> {
    for (const [id, t] of this.state.tombstones) {
      if (t.deletedByProfileId === profileId) {
        this.state.tombstones.set(id, { ...t, deletedByProfileId: null });
      }
    }
    return Promise.resolve();
  }

  listExpenses(tripId: string): Promise<Expense[]> {
    const list = [...this.state.expenses.values()]
      .filter((e) => e.tripId === tripId)
      .sort(
        (a, b) =>
          b.spentAt.getTime() - a.spentAt.getTime() ||
          b.createdAt.getTime() - a.createdAt.getTime() ||
          a.id.localeCompare(b.id),
      );
    return Promise.resolve(list.map(copyExpense));
  }

  insertSettlement(s: Settlement): Promise<boolean> {
    if (this.state.settlements.has(s.id)) return Promise.resolve(false);
    this.state.settlements.set(s.id, copySettlement(s));
    return Promise.resolve(true);
  }

  deleteSettlement(id: string): Promise<void> {
    this.state.settlements.delete(id);
    return Promise.resolve();
  }

  findSettlement(id: string): Promise<Settlement | null> {
    const found = this.state.settlements.get(id);
    return Promise.resolve(found ? copySettlement(found) : null);
  }

  listSettlements(tripId: string): Promise<Settlement[]> {
    const list = [...this.state.settlements.values()]
      .filter((s) => s.tripId === tripId)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id));
    return Promise.resolve(list.map(copySettlement));
  }

  hasActivity(tripId: string): Promise<boolean> {
    const any =
      [...this.state.expenses.values()].some((e) => e.tripId === tripId) ||
      [...this.state.settlements.values()].some((s) => s.tripId === tripId);
    return Promise.resolve(any);
  }

  deleteTripData(tripId: string): Promise<void> {
    for (const [id, e] of this.state.expenses)
      if (e.tripId === tripId) this.state.expenses.delete(id);
    for (const [id, s] of this.state.settlements) {
      if (s.tripId === tripId) this.state.settlements.delete(id);
    }
    for (const [id, t] of this.state.tombstones) {
      if (t.tripId === tripId) this.state.tombstones.delete(id);
    }
    for (const key of this.state.reminders.keys()) {
      if (key.startsWith(`${tripId}|`)) this.state.reminders.delete(key);
    }
    return Promise.resolve();
  }

  touchReminder(
    tripId: string,
    debtorId: string,
    creditorId: string,
    now: Date,
    minGapMs: number,
  ): Promise<boolean> {
    const key = `${tripId}|${debtorId}|${creditorId}`;
    const last = this.state.reminders.get(key);
    if (last !== undefined && last.getTime() > now.getTime() - minGapMs) {
      return Promise.resolve(false);
    }
    this.state.reminders.set(key, now);
    return Promise.resolve(true);
  }

  incrementReceiptReads(profileId: string, day: string, limit: number): Promise<boolean> {
    const key = `${profileId}|${day}`;
    const count = this.state.receiptReads.get(key) ?? 0;
    if (count >= limit) return Promise.resolve(false);
    this.state.receiptReads.set(key, count + 1);
    return Promise.resolve(true);
  }

  deleteReceiptReads(profileId: string): Promise<void> {
    for (const key of this.state.receiptReads.keys()) {
      if (key.startsWith(`${profileId}|`)) this.state.receiptReads.delete(key);
    }
    return Promise.resolve();
  }

  releaseReceiptRead(profileId: string, day: string): Promise<void> {
    const key = `${profileId}|${day}`;
    const count = this.state.receiptReads.get(key) ?? 0;
    if (count > 0) this.state.receiptReads.set(key, count - 1);
    return Promise.resolve();
  }

  getRates(date: string): Promise<StoredRates | null> {
    const found = this.state.rates.get(date);
    return Promise.resolve(found ? { ...found, rates: { ...found.rates } } : null);
  }

  putRates(date: string, rates: Record<string, string>, publishedDate: string): Promise<void> {
    this.state.rates.set(date, { rates: { ...rates }, publishedDate });
    return Promise.resolve();
  }

  listForParticipant(
    participantIds: string[],
  ): Promise<{ expenses: Expense[]; settlements: Settlement[] }> {
    const ids = new Set(participantIds);
    const expenses = [...this.state.expenses.values()]
      .filter((e) => ids.has(e.paidBy) || e.shares.some((s) => ids.has(s.participantId)))
      .sort(
        (a, b) =>
          b.spentAt.getTime() - a.spentAt.getTime() ||
          b.createdAt.getTime() - a.createdAt.getTime() ||
          a.id.localeCompare(b.id),
      );
    const settlements = [...this.state.settlements.values()]
      .filter((s) => ids.has(s.from) || ids.has(s.to))
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id));
    return Promise.resolve({
      expenses: expenses.map(copyExpense),
      settlements: settlements.map(copySettlement),
    });
  }

  /** Cola de transacciones: en memoria se ejecutan de una en una, como si fueran serializables. */
  private queue: Promise<unknown> = Promise.resolve();

  /**
   * Guarda una copia del estado y la restaura solo si `fn` lanza. Las transacciones esperan su
   * turno; dentro, `fn` recibe un repositorio cuyo `withTransaction` no vuelve a la cola.
   */
  withTransaction<T>(fn: (repo: ExpenseRepository) => Promise<T>): Promise<T> {
    const run = async (): Promise<T> => {
      const snapshot: State = {
        expenses: new Map(this.state.expenses),
        settlements: new Map(this.state.settlements),
        tombstones: new Map(this.state.tombstones),
        rates: new Map(this.state.rates),
        reminders: new Map(this.state.reminders),
        receiptReads: new Map(this.state.receiptReads),
      };
      const tx = Object.create(this) as InMemoryExpenseRepository;
      tx.withTransaction = (inner) => inner(tx);
      try {
        return await fn(tx);
      } catch (error) {
        this.state = snapshot;
        throw error;
      }
    };
    const result = this.queue.then(run);
    this.queue = result.catch(() => undefined);
    return result;
  }
}
