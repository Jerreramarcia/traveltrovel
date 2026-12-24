import type { Draft } from "../domain/draft.js";
import type { Plan, PlanSummaryRow, PlanVersion } from "../domain/plan.js";

export interface PlanRepository {
  /** Crea el plan con sus versiones, días y paradas, todo o nada. */
  insert(plan: Plan, versions: PlanVersion[]): Promise<void>;
  findById(id: string): Promise<Plan | null>;
  /** Como `findById`, y dentro de `withTransaction` bloquea la fila hasta el final: serializa envíos. */
  findByIdForUpdate(id: string): Promise<Plan | null>;
  /** La versión con sus días y paradas, o `null` si no existe. */
  getVersion(planId: string, version: number): Promise<PlanVersion | null>;
  /**
   * La tarjeta de la versión publicada de cada plan (sin importar su estado), en el orden de `ids`.
   * Los que no existen o no tienen versión publicada no salen.
   */
  listSummaries(ids: string[]): Promise<PlanSummaryRow[]>;
  /** Cambia las columnas del plan (estado, versiones, destacado, usos). `false` si no existe. */
  update(plan: Plan): Promise<boolean>;
  /** El plan de `profile` que sale de ese viaje, si lo hay. */
  findBySourceTrip(tripId: string): Promise<Plan | null>;
  /** Crea un plan que aún no tiene versiones (solo su borrador), todo o nada. */
  insertDraftPlan(plan: Plan, draft: Draft): Promise<void>;
  getDraft(planId: string, version: number): Promise<Draft | null>;
  /** Crea o reemplaza el borrador de esa versión. */
  saveDraft(draft: Draft): Promise<void>;
  /** Crea o reemplaza la versión entera, con sus días y paradas. */
  putVersion(version: PlanVersion): Promise<void>;
  /** Borra el plan con todo lo suyo: versiones, días, paradas, borradores, revisiones, usos e índice. */
  deletePlan(planId: string): Promise<void>;
  /**
   * Ejecuta `fn` con un repositorio que opera en una sola transacción: si `fn` lanza, no queda
   * nada. Dentro hay que usar el repositorio recibido, no este.
   */
  withTransaction<T>(fn: (repo: PlanRepository) => Promise<T>): Promise<T>;
}
