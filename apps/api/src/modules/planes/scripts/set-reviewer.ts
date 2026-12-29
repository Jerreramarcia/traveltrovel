import type { PlanRepository } from "../application/plan-repository.js";

/** Puerto: el perfil de una cuenta por su correo (lo implementa el script que lo ejecuta). */
export interface ProfileDirectory {
  /** El perfil de esa cuenta y si su correo está verificado, o `null` si no hay cuenta (o su perfil está borrado). */
  findAccountByEmail(email: string): Promise<{ profileId: string; emailVerified: boolean } | null>;
}

export type SetReviewerDeps = {
  plans: Pick<PlanRepository, "addReviewer" | "deleteReviewer">;
  profiles: ProfileDirectory;
};

/**
 * Añade (`on`) o quita la cuenta de `planes.reviewers`. Es lo único que da o quita ese permiso:
 * la app no tiene ninguna ruta para ello. Idempotente. Lanza si no hay cuenta con ese correo.
 */
export async function setReviewer(
  deps: SetReviewerDeps,
  email: string,
  on: boolean,
): Promise<void> {
  const normalized = email.trim().toLowerCase();
  if (normalized === "") throw new Error("Falta el correo de la cuenta");
  const account = await deps.profiles.findAccountByEmail(normalized);
  if (account === null) throw new Error(`No hay ninguna cuenta con el correo ${normalized}`);
  // Dar la cuenta revisora a un correo sin verificar la daría a quien lo registre sin ser su dueño.
  if (on && !account.emailVerified) {
    throw new Error(`El correo ${normalized} no está verificado: no se le da la cuenta revisora`);
  }
  if (on) await deps.plans.addReviewer(account.profileId);
  else await deps.plans.deleteReviewer(account.profileId);
}
