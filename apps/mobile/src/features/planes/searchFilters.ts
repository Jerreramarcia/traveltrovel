import { useSyncExternalStore } from "react";
import type { PlanCategory, PlanDuration, PlanOrder, PlanQuery } from "./api";

/** «Valoración de 4,5 o más» (spec §6.3): la nota mínima del filtro de Filtros. */
export const HIGH_RATING = 4.5;

// Lo que se busca y los filtros activos, compartido entre Buscar y Filtros (dos rutas). Solo en
// memoria del módulo: cada búsqueda nueva empieza limpia (`resetSearch`).

export type SearchState = {
  q: string;
  duracion: PlanDuration | null;
  categoria: PlanCategory | null;
  /** «Solo Plan probado». */
  verified: boolean;
  /** «Valoración de 4,5 o más». */
  minRating: boolean;
  /** El orden no es un filtro: «Borrar todo» y «Quitar filtros» lo dejan como está. */
  order: PlanOrder;
};

const NO_FILTERS = { duracion: null, categoria: null, verified: false, minRating: false } as const;
const EMPTY: SearchState = { q: "", ...NO_FILTERS, order: "relevance" };

let state: SearchState = EMPTY;
const listeners = new Set<() => void>();

function set(next: SearchState) {
  state = next;
  for (const listener of listeners) listener();
}

export const getSearch = (): SearchState => state;
export const setSearch = (patch: Partial<SearchState>): void => {
  set({ ...state, ...patch });
};
/** Empieza una búsqueda nueva, con un texto inicial si se viene de otra pantalla. */
export const resetSearch = (q = ""): void => {
  set({ ...EMPTY, q });
};
/** Quita los filtros y deja el texto y el orden. */
export const clearFilters = (): void => {
  set({ ...state, ...NO_FILTERS });
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export function useSearch(): SearchState {
  return useSyncExternalStore(subscribe, getSearch, getSearch);
}

/** La consulta a la API con lo que hay en `state`. */
export function toQuery(search: SearchState): PlanQuery {
  return {
    ...(search.q.trim() === "" ? {} : { q: search.q.trim() }),
    ...(search.duracion === null ? {} : { duracion: search.duracion }),
    ...(search.categoria === null ? {} : { categoria: search.categoria }),
    ...(search.verified ? { verified: true } : {}),
    ...(search.minRating ? { minRating: HIGH_RATING } : {}),
    ...(search.order === "relevance" ? {} : { order: search.order }),
  };
}

export const hasFilters = (search: SearchState): boolean =>
  search.duracion !== null || search.categoria !== null || search.verified || search.minRating;
