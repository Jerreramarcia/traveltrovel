import type { DomainEvent } from "@app/shared";

/** Se publica tras confirmar un cambio del plan: el viaje o sus paradas. */
export type TripPlanChanged = DomainEvent & {
  type: "viajes.TripPlanChanged";
  tripId: string;
  tripName: string;
  actorProfileId: string;
};

/** Se publica tras borrar un viaje, con los miembros activos que tenía justo antes. */
export type TripDeleted = DomainEvent & {
  type: "viajes.TripDeleted";
  tripId: string;
  tripName: string;
  actorProfileId: string;
  recipientProfileIds: string[];
};

export type TripEvent = TripPlanChanged | TripDeleted;
