import type { DomainEvent } from "@app/shared";
import type { ExpenseRepository } from "./expense-repository.js";

/** Lo que `gastos` necesita de `identidad.AccountDeleted` (`gastos` no importa `identidad`). */
export type AccountDeletedEvent = DomainEvent & {
  type: "identidad.AccountDeleted";
  profileId: string;
};

/**
 * Borrar la cuenta borra sus contadores de lecturas de ticket y la quita de las lápidas de los
 * gastos que borró (desde entonces sale como «Antiguo miembro»).
 */
export async function handleAccountDeleted(
  repo: Pick<ExpenseRepository, "deleteReceiptReads" | "forgetDeleter">,
  event: Pick<AccountDeletedEvent, "profileId">,
): Promise<void> {
  await repo.deleteReceiptReads(event.profileId);
  await repo.forgetDeleter(event.profileId);
}
