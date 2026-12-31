import { APP_NAME } from "@app/shared";

/** Puerto de `guardados`: ¿tiene esa persona guardado el plan? */
export interface SavedPlans {
  isSaved(profileId: string, planId: string): Promise<boolean>;
}

/**
 * Enlace a la página de una persona: `username` solo con «Perfil público» encendido; si no, `null`
 * y la página se abre por `profileId`.
 */
export type ProfileLink = { username: string | null; profileId: string };

/** El nombre de cada autor y el enlace a su página (lo implementa `app.ts` sobre `perfil`). */
export interface AuthorNames {
  /**
   * Nombre y enlace en una sola lectura del perfil (una por tarjeta). `link` es `null` si la
   * cuenta se borró; todo, `null` si no existe.
   */
  profileOf(profileId: string): Promise<{ name: string; link: ProfileLink | null } | null>;
}

/** Puerto de `comunidad`: los creadores que una persona ha ocultado (sus perfiles). */
export interface HiddenCreators {
  of(profileId: string): Promise<string[]>;
}

/**
 * Puerto de `medios`: los ids de las fotos y los vídeos que subió una cuenta. Se pregunta al borrar
 * la cuenta, antes de que `medios` olvide quién los subió.
 */
export interface UploadedMedia {
  idsOf(profileId: string): Promise<string[]>;
}

/** Cómo se colocó una foto en su parada; `null` en las de antes de la 6b (cuenta como a mano). */
export type PlacedBy = "gps" | "time" | "manual";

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
  /** Con `sourceMediaId` (la foto del viaje de la que es copia) si lo sabe: lo pide la selección. */
  listForPlan(
    planId: string,
    version: number,
  ): Promise<(PlanMediaItem & { sourceMediaId?: string | null })[]>;
  serve(
    planId: string,
    version: number,
    mediaId: string,
    variant: "main" | "preview",
    rangeHeader?: string,
  ): Promise<PlanMediaFile | null>;
}

/** Nombre con el que se firman los planes de la app. */
export const APP_AUTHOR_NAME = APP_NAME;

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

/** Las fechas de un viaje y el día de cada parada: lo que piden las pruebas de «Plan probado». */
export type TripForEvidence = {
  startDate: string;
  /** `YYYY-MM-DD`, el último día. */
  endDate: string;
  stops: { id: string; dayNumber: number }[];
};

/** Puerto de `viajes`: leer el itinerario de un viaje mío. */
export interface TripSource {
  /** 404 si `profileId` no es miembro del viaje; 403 si no lo organiza. */
  readForPlan(profileId: string, tripId: string): Promise<TripForPlan>;
  /**
   * Para la revisora, que no es del viaje: sus fechas y el día de cada parada, nada más. `null` si
   * el viaje ya no existe.
   */
  readForEvidence(tripId: string): Promise<TripForEvidence | null>;
}

/** Un viaje en el que puedo editar el plan (organizador o viajero) tal como lo ve `planes`. */
export type EditableTrip = {
  tripId: string;
  name: string;
  /** Días que dura el viaje. */
  days: number;
  /** Dónde están sus paradas (para saber si el plan es del mismo destino). */
  stops: { lat: number; lng: number }[];
};

/** Una parada de un plan lista para copiarse en un viaje. */
export type StopToCopy = {
  name: string;
  address: string | null;
  lat: number;
  lng: number;
  startTime: string;
  durationMinutes: number;
  notes: string;
  /** «Cómo llegar a la siguiente», si el autor lo escribió. */
  travelNote: string | null;
  /** De dónde sale: el plan, su versión y la parada. */
  source: { planId: string; version: number; stopId: string };
};

/** Puerto de `viajes`: los viajes donde puedo meter un plan y copiar en ellos (se implementa en `app.ts`). */
export interface TripTarget {
  /** Solo los viajes donde mi rol es organizador o viajero. */
  editableTrips(profileId: string): Promise<EditableTrip[]>;
  /** 404 si no soy miembro; 403 si mi rol no puede editar el plan del viaje. */
  getEditableTrip(profileId: string, tripId: string): Promise<EditableTrip>;
  /**
   * Copia los días (el `i`-ésimo va al día `startDay + i`), detrás de lo que hubiera, en una
   * sola transacción. 422 `PLAN_DOES_NOT_FIT` si no caben. Con `tripPlan`, el viaje lo recuerda.
   */
  addStops(
    profileId: string,
    tripId: string,
    startDay: number,
    days: StopToCopy[][],
    tripPlan?: { planId: string; title: string; authorName: string },
  ): Promise<void>;
  createTrip(
    profileId: string,
    input: {
      name: string;
      destinationName: string;
      lat: number;
      lng: number;
      timeZone: string;
      startDate: string;
      days: StopToCopy[][];
      plan: { planId: string; title: string; authorName: string };
    },
  ): Promise<{ tripId: string }>;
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
  /**
   * Parada, fecha, día y cómo se colocó cada foto de ese viaje (las pruebas de «Plan probado»): todas,
   * se copiaran o no al plan. Sin pedir que sea miembro: lo usa la revisora. Nunca da coordenadas:
   * no se guardan.
   */
  photoEvidence(tripId: string): Promise<
    {
      id: string;
      /** La parada del viaje donde está colocada. */
      stopId: string | null;
      takenAt: string | null;
      dayNumber: number | null;
      placedBy: PlacedBy | null;
    }[]
  >;
}

export type PlanMediaRow = PlanMediaItem & {
  sourceMediaId: string | null;
  /** Foto del viaje de la que sale una copia difuminada. */
  blurredFrom: string | null;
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
  /**
   * Copia en R2 medios de una versión del plan (la publicada) a otra (la siguiente), con filas
   * nuevas que conservan de qué foto del viaje salen y de cuál son copia difuminada. Si algo falla
   * a medias, borra lo copiado y lanza: nunca queda nada en R2 sin fila. Fuera de transacciones.
   */
  copyFromPlan(input: {
    planId: string;
    fromVersion: number;
    toVersion: number;
    items: {
      mediaId: string;
      stopId: string | null;
      position: number;
      people: "none" | "blurred" | "permission";
    }[];
  }): Promise<
    {
      id: string;
      /** El medio de `fromVersion` del que es copia. */
      fromId: string;
      stopId: string | null;
      position: number;
      people: "none" | "blurred" | "permission";
    }[]
  >;
  /** Borra solo esos medios de esa versión (filas y ficheros); los que no existen se ignoran. */
  removeMany(planId: string, version: number, mediaIds: string[]): Promise<void>;
  /**
   * Los medios de cualquier plan y versión que salen de esas fotos o vídeos del viaje: sus copias
   * (`sourceMediaId`) y sus copias difuminadas (`blurredFrom`).
   */
  listBySources(sourceMediaIds: string[]): Promise<
    {
      id: string;
      planId: string;
      version: number;
      sourceMediaId: string | null;
      blurredFrom: string | null;
    }[]
  >;
  putBlurredPhoto(input: {
    /** Id del cliente: repetir con lo mismo devuelve lo guardado; con otra cosa, 409. */
    id?: string;
    planId: string;
    version: number;
    stopId: string | null;
    position: number;
    width: number;
    height: number;
    sourceMediaId?: string | null;
    blurredFrom?: string | null;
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
