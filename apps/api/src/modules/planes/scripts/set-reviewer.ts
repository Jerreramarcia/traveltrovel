import type { PlanRepository } from "../application/plan-repository.js";

/** Puerto: el perfil de una cuenta por su correo (lo implementa el script que lo ejecuta). */
export interface ProfileDirectory {
  /** El id del perfil de esa cuenta, o `null` si no hay cuenta (o su perfil está borrado). */
  findProfileIdByEmail(email: string): Promise<string | null>;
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
  const profileId = await deps.profiles.findProfileIdByEmail(normalized);
  if (profileId === null) throw new Error(`No hay ninguna cuenta con el correo ${normalized}`);
  if (on) await deps.plans.addReviewer(profileId);
  else await deps.plans.deleteReviewer(profileId);
}
