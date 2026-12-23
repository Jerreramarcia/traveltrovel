import type { Expense, Settlement } from "../domain/expense.js";

/** Tipos de un día: EUR como base, valores en texto (decimal con 12 decimales). */
export type StoredRates = {
  rates: Record<string, string>;
  /** Día que publicó el proveedor; puede ser anterior al pedido (fines de semana, festivos). */
  publishedDate: string;
};

export interface ExpenseRepository {
  /** Guarda el gasto con sus partes. */
  insertExpense(e: Expense): Promise<void>;
  /** Actualiza el gasto y reemplaza sus partes, todo en la misma transacción. */
  updateExpense(e: Expense): Promise<void>;
  /** Borra el gasto y, en cascada, sus partes. */
  deleteExpense(id: string): Promise<void>;
  findExpense(id: string): Promise<Expense | null>;
  /** Del más reciente al más antiguo (`spentAt` descendente, luego `createdAt` descendente). */
  listExpenses(tripId: string): Promise<Expense[]>;

  insertSettlement(s: Settlement): Promise<void>;
  deleteSettlement(id: string): Promise<void>;
  findSettlement(id: string): Promise<Settlement | null>;
  /** Del más antiguo al más reciente. */
  listSettlements(tripId: string): Promise<Settlement[]>;

  /** `true` si el viaje tiene algún gasto o algún pago. */
  hasActivity(tripId: string): Promise<boolean>;
  /** Borra gastos, partes, pagos y recordatorios del viaje. */
  deleteTripData(tripId: string): Promise<void>;

  /**
   * Upsert condicional: registra el recordatorio en `now` y devuelve `true`, o `false`
   * si el último fue hace menos de `minGapMs`.
   */
  touchReminder(
    tripId: string,
    debtorId: string,
    creditorId: string,
    now: Date,
    minGapMs: number,
  ): Promise<boolean>;
  /**
   * Upsert condicional: suma una lectura de ticket de ese perfil y día (`YYYY-MM-DD`) y
   * devuelve `true`, o `false` si ya llegó a `limit`.
   */
  incrementReceiptReads(profileId: string, day: string, limit: number): Promise<boolean>;
  /** Borra los contadores de lecturas de ticket de una cuenta borrada. */
  deleteReceiptReads(profileId: string): Promise<void>;
  /** Devuelve una lectura reservada con `incrementReceiptReads` (el proveedor falló). Nunca baja de 0. */
  releaseReceiptRead(profileId: string, day: string): Promise<void>;

  /** Tipos guardados de un día (`YYYY-MM-DD`), o `null`. */
  getRates(date: string): Promise<StoredRates | null>;
  /** Guarda (o reemplaza) los tipos de un día. */
  putRates(date: string, rates: Record<string, string>, publishedDate: string): Promise<void>;

  /**
   * Gastos donde alguno de esos participantes pagó o tiene parte, y pagos donde alguno
   * interviene. Sirve para la exportación.
   */
  listForParticipant(
    participantIds: string[],
  ): Promise<{ expenses: Expense[]; settlements: Settlement[] }>;

  /** Ejecuta `fn` en una sola transacción; dentro hay que usar el repositorio recibido. */
  withTransaction<T>(fn: (repo: ExpenseRepository) => Promise<T>): Promise<T>;
}
