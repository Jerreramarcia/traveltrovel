import type { ExpenseRepository } from "./expense-repository.js";

/**
 * El puerto `TripExpenses` de `viajes` («¿tiene gastos o pagos?», que bloquea cambiar la moneda).
 * `viajes` define el tipo; aquí basta con la misma forma, porque `gastos` no importa `viajes`.
 */
export function createTripExpenses(repo: Pick<ExpenseRepository, "hasActivity">): {
  hasActivity(tripId: string): Promise<boolean>;
} {
  return { hasActivity: (tripId) => repo.hasActivity(tripId) };
}
