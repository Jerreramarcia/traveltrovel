import type { PlanSummary } from "@app/contracts";

/** Puerto de `grupo` (se implementa en `app.ts`; `guardados` no importa `grupo` ni `viajes`). */
export interface TripMembers {
  /** `true` si es miembro activo del viaje. */
  isMember(tripId: string, profileId: string): Promise<boolean>;
  /** Viajes donde es miembro activo. */
  tripIdsOf(profileId: string): Promise<string[]>;
}

/** Una parada de un plan tal como se copia a un lugar guardado. */
export type PlanStopCard = {
  id: string;
  /** El linaje de la parada: el mismo en todas las versiones del plan. */
  originStopId: string;
  name: string;
  kind: string;
  neighborhood: string;
  lat: number;
  lng: number;
};

export type PlanCard = { summary: PlanSummary; stops: PlanStopCard[] };

/**
 * Puerto de `planes` (se implementa en `app.ts` con `getPublicPlan`): el plan tal como lo ve esa
 * persona, o `null` si no existe o no puede verlo (borrador, sin aprobar, oculto y no guardado).
 */
export interface PlanSource {
  get(profileId: string, planId: string): Promise<PlanCard | null>;
}
