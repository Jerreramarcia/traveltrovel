import type { PlanMedia } from "../domain/plan-media.js";

export interface PlanMediaRepository {
  /** Guarda todos los medios de una vez (todo o nada). */
  insertMany(items: PlanMedia[]): Promise<void>;
  find(id: string): Promise<PlanMedia | null>;
  /** Los medios de una versión de un plan, por `position` y luego `id`. */
  listForPlan(planId: string, version: number): Promise<PlanMedia[]>;
  /** Borra las filas de una versión. */
  deleteVersion(planId: string, version: number): Promise<void>;
  /** Borra las filas de todas las versiones de un plan. */
  deletePlan(planId: string): Promise<void>;
  /** Suma de bytes de los medios de planes (aviso de espacio). */
  totalBytes(): Promise<number>;
}
