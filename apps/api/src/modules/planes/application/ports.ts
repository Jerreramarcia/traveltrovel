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
