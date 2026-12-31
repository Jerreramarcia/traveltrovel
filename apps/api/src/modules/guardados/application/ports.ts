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
 * persona (`null`: sin sesión, como en una lista pública), o `null` si no existe o no puede verlo
 * (borrador, sin aprobar, oculto o retirado y no guardado).
 */
export interface PlanSource {
  get(viewer: string | null, planId: string): Promise<PlanCard | null>;
}

/** La dueña de una lista: `username` solo con «Perfil público» encendido (si no, `null`). */
export type ListOwner = { name: string; username: string | null };

/** Puerto de `perfil` (se implementa en `app.ts`): `null` si no existe o borró la cuenta. */
export interface ListOwners {
  of(profileId: string): Promise<ListOwner | null>;
}
