import type { PlanMedia, PlanPeople } from "../domain/plan-media.js";

export interface PlanMediaRepository {
  /** Guarda todos los medios de una vez (todo o nada). */
  insertMany(items: PlanMedia[]): Promise<void>;
  find(id: string): Promise<PlanMedia | null>;
  /** Los medios de una versión de un plan, por `position` y luego `id`. */
  listForPlan(planId: string, version: number): Promise<PlanMedia[]>;
  /**
   * Los medios de cualquier plan y versión que salen de esas fotos o vídeos del viaje: copias
   * (`sourceMediaId`) y difuminadas (`blurredFrom`).
   */
  listBySources(sourceMediaIds: string[]): Promise<PlanMedia[]>;
  /** Borra las filas de una versión. */
  deleteVersion(planId: string, version: number): Promise<void>;
  /** Borra las filas de todas las versiones de un plan. */
  deletePlan(planId: string): Promise<void>;
  /** Borra las filas con esos ids (los que no existen se ignoran). */
  deleteMany(ids: string[]): Promise<void>;
  /** Cambia parada, posición y personas de esos medios (el resto de sus campos no cambia). */
  updatePlacement(
    items: { id: string; stopId: string | null; position: number; people: PlanPeople }[],
  ): Promise<void>;
  /** Suma de bytes de los medios de planes (aviso de espacio). */
  totalBytes(): Promise<number>;
}
