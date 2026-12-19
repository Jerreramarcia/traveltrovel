import type { Acceptance } from "../domain/acceptance.js";

export interface AcceptanceRepository {
  /**
   * Guarda las aceptaciones que aún no existen (clave: perfil, documento y versión); las que ya
   * estaban no se tocan, ni su fecha. Es seguro entre peticiones concurrentes.
   */
  insertMany(acceptances: Acceptance[]): Promise<void>;
  /** De la más antigua a la más reciente; a igual fecha, por documento y versión. */
  listByProfile(profileId: string): Promise<Acceptance[]>;
}
