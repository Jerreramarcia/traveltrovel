import type { DomainEvent } from "@app/shared";

/**
 * Se publica tras borrar un plan (su autor borra uno que nunca salió, o se borra su cuenta):
 * `comunidad` borra sus reseñas con sus fotos y sus «¿Qué tal fue?».
 */
export type PlanDeleted = DomainEvent & { type: "planes.PlanDeleted"; planId: string };

/**
 * Se publica cuando, al borrar una cuenta, se quitan de un plan de otra persona las fotos y los
 * vídeos que esa cuenta subió: `notificaciones` avisa al autor del plan con cuántas fueron.
 */
export type MediaRemovedAccountDeleted = DomainEvent & {
  type: "planes.MediaRemovedAccountDeleted";
  planId: string;
  planTitle: string;
  authorProfileId: string;
  /** Cuántas fotos o vídeos del viaje distintos se quitaron de ese plan. */
  removed: number;
};
