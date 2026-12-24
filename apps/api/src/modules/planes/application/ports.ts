/** Puerto de `guardados` (tarea 8): ¿tiene esa persona guardado el plan? */
export interface SavedPlans {
  isSaved(profileId: string, planId: string): Promise<boolean>;
}

/** Quien no guardó nada: hasta que `guardados` implemente el puerto. */
export const noSavedPlans: SavedPlans = { isSaved: () => Promise.resolve(false) };

/** Nombres de los autores (los implementa `app.ts` sobre `perfil`). */
export interface AuthorNames {
  nameOf(profileId: string): Promise<string | null>;
}

export type PlanMediaItem = {
  id: string;
  kind: "photo" | "video";
  stopId: string | null;
  width: number;
  height: number;
  durationSeconds: number | null;
  position: number;
};

export type PlanMediaFile =
  | {
      kind: "file";
      body: ReadableStream;
      contentType: string;
      /** Tamaño del fichero entero. */
      size: number;
      /** El trozo servido (206), o `null` si es entero (200). */
      range: { offset: number; length: number } | null;
    }
  | { kind: "unsatisfiable"; size: number };

/** Puerto de `medios` (`PlanMediaStore`): los ficheros de cada versión de un plan. */
export interface PlanMediaReader {
  listForPlan(planId: string, version: number): Promise<PlanMediaItem[]>;
  serve(
    planId: string,
    version: number,
    mediaId: string,
    variant: "main" | "preview",
    rangeHeader?: string,
  ): Promise<PlanMediaFile | null>;
}

/** Nombre con el que se firman los planes de la app. */
export const APP_AUTHOR_NAME = "TravelTrovel";

/** El viaje de origen de un borrador tal como lo ve `planes`: nunca lleva reservas, gastos ni nombres. */
export type TripForPlan = {
  trip: {
    name: string;
    destinationName: string;
    timeZone: string;
    startDate: string;
    days: number;
  };
  /** Todas las paradas, con el traslado a la siguiente y el coste estimado en euros. */
  stops: {
    id: string;
    dayNumber: number;
    position: number;
    name: string;
    lat: number;
    lng: number;
    startTime: string | null;
    durationMinutes: number | null;
    travelToNext: { mode: string; minutes: number } | null;
    estimatedCost: number | null;
  }[];
  role: "organizer" | "traveler";
};

/** Puerto de `viajes`: leer el itinerario de un viaje mío. */
export interface TripSource {
  /** 404 si `profileId` no es miembro del viaje; 403 si no lo organiza. */
  readForPlan(profileId: string, tripId: string): Promise<TripForPlan>;
}

/** Puerto de `gastos`: el gasto real por persona y día, en euros redondeados (`null` si no se sabe). */
export interface TripBudget {
  perPersonPerDay(tripId: string): Promise<number | null>;
}

/** Puerto de `medios` (`TripMediaSource`): qué fotos y vídeos del viaje se pueden elegir. */
export interface TripMediaPicker {
  /** Los que no existen (o son vídeos pendientes) no salen. 404 si no soy miembro del viaje. */
  getForPlan(
    profileId: string,
    tripId: string,
    mediaIds: string[],
  ): Promise<{ id: string; kind: "photo" | "video"; visibleToProfile: boolean }[]>;
}

export type PlanMediaRow = PlanMediaItem & {
  sourceMediaId: string | null;
  people: "none" | "blurred" | "permission";
};

/** Puerto de `medios` (`PlanMediaStore`): los ficheros de las versiones en borrador. */
export interface PlanMediaWriter {
  listForPlan(planId: string, version: number): Promise<PlanMediaRow[]>;
  /** Si falta alguno no copia nada y lo da en `missing`. */
  copyFromTrip(
    profileId: string,
    input: {
      planId: string;
      version: number;
      tripId: string;
      items: {
        mediaId: string;
        stopId: string | null;
        position: number;
        people?: "none" | "blurred" | "permission";
      }[];
    },
  ): Promise<{
    missing: string[];
    media: {
      id: string;
      stopId: string | null;
      position: number;
      people: "none" | "blurred" | "permission";
    }[];
  }>;
  /** Borra solo esos medios de esa versión (filas y ficheros); los que no existen se ignoran. */
  removeMany(planId: string, version: number, mediaIds: string[]): Promise<void>;
  putBlurredPhoto(input: {
    planId: string;
    version: number;
    stopId: string | null;
    position: number;
    width: number;
    height: number;
    sourceMediaId?: string | null;
    people?: "none" | "blurred" | "permission";
    files: { image: ArrayBuffer; thumb: ArrayBuffer };
  }): Promise<{ id: string }>;
  arrange(
    planId: string,
    version: number,
    keep: {
      mediaId: string;
      stopId: string | null;
      position: number;
      people: "none" | "blurred" | "permission";
    }[],
  ): Promise<unknown>;
  /** Borra los medios de una versión (filas y ficheros), p. ej. la que sustituye una aprobada. */
  deleteVersion(planId: string, version: number): Promise<void>;
  deletePlan(planId: string): Promise<void>;
}
