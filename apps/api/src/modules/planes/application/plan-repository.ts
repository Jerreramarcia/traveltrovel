import type { Draft } from "../domain/draft.js";
import type { Plan, PlanSummaryRow, PlanVersion } from "../domain/plan.js";
import type { PlanReview } from "../domain/review.js";

export type UseResponse = { tripId: string };
export type UseClaim =
  { state: "claimed" } | { state: "pending" } | { state: "done"; response: UseResponse };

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
  /**
   * Cambia las columnas del plan (estado, versiones, destacado, usos, insignia y retirada). La copia
   * de la nota no: esa solo la cambia `setRating`. `false` si no existe.
   */
  update(plan: Plan): Promise<boolean>;
  /**
   * Guarda la copia de la nota (`comunidad.PlanRatingChanged`), calculada en `at`. Una nota
   * calculada antes que la guardada no la pisa (a la misma hora, sí). `false` si el plan no existe
   * o la nota llegó tarde.
   */
  setRating(planId: string, average: number | null, count: number, at: Date): Promise<boolean>;
  /** Apunta fotos o vídeos del viaje que ese plan ya no puede volver a copiar (sin repetir). */
  blockMedia(planId: string, sourceMediaIds: string[]): Promise<void>;
  /** Los que la moderación o un borrado de cuenta quitaron de ese plan. */
  listBlockedMedia(planId: string): Promise<string[]>;
  /** El plan de partida con ese slug (solo los de la app lo llevan), o `null`. */
  findBySlug(slug: string): Promise<Plan | null>;
  /** El plan de `profile` que sale de ese viaje, si lo hay. */
  findBySourceTrip(tripId: string): Promise<Plan | null>;
  /** Crea un plan que aún no tiene versiones (solo su borrador), todo o nada. */
  insertDraftPlan(plan: Plan, draft: Draft): Promise<void>;
  getDraft(planId: string, version: number): Promise<Draft | null>;
  /** Crea o reemplaza el borrador de esa versión. */
  saveDraft(draft: Draft): Promise<void>;
  /** Crea o reemplaza la versión entera, con sus días y paradas. */
  putVersion(version: PlanVersion): Promise<void>;
  /**
   * Borra el plan con todo lo suyo: versiones, días, paradas, borradores, revisiones, usos, fotos
   * bloqueadas e índice.
   */
  deletePlan(planId: string): Promise<void>;
  /** Los planes de una persona (con cuenta), el más reciente primero. */
  listByAuthor(profileId: string): Promise<Plan[]>;
  /** Las versiones en revisión (de cualquier plan), la enviada hace más tiempo primero. */
  listInReview(): Promise<{ planId: string; version: number }[]>;
  addReview(review: PlanReview): Promise<void>;
  /** La última decisión sobre esa versión, o `null`. */
  latestReview(planId: string, version: number): Promise<PlanReview | null>;
  /**
   * Apunta que el viaje usa el plan y suma 1 a `uses`, todo junto. `false` (sin sumar) si ese
   * viaje ya lo había usado.
   */
  recordUse(planId: string, tripId: string): Promise<boolean>;
  /** Los planes que ha usado un viaje («Usar este plan»). */
  listPlansUsedInTrip(tripId: string): Promise<string[]>;
  /** Borra los usos de un viaje borrado. `uses` no baja: cuenta los viajes que lo usaron alguna vez. */
  deleteTripUses(tripId: string): Promise<void>;
  /**
   * Reserva la `Idempotency-Key` de esa persona para «usar un plan». `claimed`: es nueva (o la
   * anterior se creó antes de `expiredBefore`, o sigue sin respuesta y se creó antes de
   * `abandonedBefore`); `pending`: otra petición la está atendiendo; `done`: ya se atendió y
   * esta es su respuesta. De paso borra hasta 100 claves de cualquiera creadas antes de
   * `expiredBefore`.
   */
  claimUseRequest(
    profileId: string,
    key: string,
    now: Date,
    expiredBefore: Date,
    abandonedBefore: Date,
  ): Promise<UseClaim>;
  saveUseResponse(profileId: string, key: string, response: UseResponse): Promise<void>;
  /** Suelta una reserva que no llegó a crear nada: reintentarla vuelve a hacerlo. */
  releaseUseRequest(profileId: string, key: string): Promise<void>;
  deleteUseRequests(profileId: string): Promise<void>;
  addReviewer(profileId: string): Promise<void>;
  isReviewer(profileId: string): Promise<boolean>;
  deleteReviewer(profileId: string): Promise<void>;
  /**
   * Ejecuta `fn` con un repositorio que opera en una sola transacción: si `fn` lanza, no queda
   * nada. Dentro hay que usar el repositorio recibido, no este.
   */
  withTransaction<T>(fn: (repo: PlanRepository) => Promise<T>): Promise<T>;
}
