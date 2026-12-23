import type { DataExportRegistry } from "../../../platform/data-export.js";
import type { ExpenseRepository } from "./expense-repository.js";
import type { TripParticipants } from "./trip-participants.js";

/**
 * Registra la sección `gastos` de la descarga de datos: lo que la persona pagó o le tocó pagar, y
 * sus pagos, en todos sus viajes (también aquellos de los que salió). Solo cifras y descripciones:
 * nunca los nombres ni las cuentas de otras personas.
 */
export function registerExpenseExport(
  registry: DataExportRegistry,
  deps: { repo: ExpenseRepository; participants: Pick<TripParticipants, "participantIdsOf"> },
): void {
  registry.register("gastos", async ({ profileId }) => {
    const ids = await deps.participants.participantIdsOf(profileId);
    const mine = new Set(ids);
    const { expenses, settlements } = await deps.repo.listForParticipant(ids);
    return {
      expenses: expenses.map((e) => ({
        id: e.id,
        tripId: e.tripId,
        description: e.description,
        category: e.category,
        amount: e.amount,
        converted: e.converted,
        spentAt: e.spentAt,
        paidByMe: mine.has(e.paidBy),
        myShares: e.shares
          .filter((s) => mine.has(s.participantId))
          .map((s) => ({ amountMinor: s.amountMinor, convertedMinor: s.convertedMinor })),
      })),
      settlements: settlements.map((s) => ({
        id: s.id,
        tripId: s.tripId,
        amount: s.amount,
        method: s.method,
        createdAt: s.createdAt,
        paidByMe: mine.has(s.from),
        receivedByMe: mine.has(s.to),
      })),
    };
  });
}
