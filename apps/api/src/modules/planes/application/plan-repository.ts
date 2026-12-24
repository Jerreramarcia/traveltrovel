import type { Plan, PlanSummaryRow, PlanVersion } from "../domain/plan.js";

export interface PlanRepository {
  /** Crea el plan con sus versiones, días y paradas, todo o nada. */
  insert(plan: Plan, versions: PlanVersion[]): Promise<void>;
  findById(id: string): Promise<Plan | null>;
  /** La versión con sus días y paradas, o `null` si no existe. */
  getVersion(planId: string, version: number): Promise<PlanVersion | null>;
  /**
   * La tarjeta de la versión publicada de cada plan (sin importar su estado), en el orden de `ids`.
   * Los que no existen o no tienen versión publicada no salen.
   */
  listSummaries(ids: string[]): Promise<PlanSummaryRow[]>;
  /** Cambia las columnas del plan (estado, versiones, destacado, usos). `false` si no existe. */
  update(plan: Plan): Promise<boolean>;
}
