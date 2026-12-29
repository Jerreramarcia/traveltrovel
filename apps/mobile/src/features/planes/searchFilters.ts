import { useSyncExternalStore } from "react";
import type { PlanCategory, PlanDuration, PlanQuery } from "./api";

// Lo que se busca y los filtros activos, compartido entre Buscar y Filtros (dos rutas). Solo en
// memoria del módulo: cada búsqueda nueva empieza limpia (`resetSearch`).

export type SearchState = {
  q: string;
  duracion: PlanDuration | null;
  categoria: PlanCategory | null;
};

const EMPTY: SearchState = { q: "", duracion: null, categoria: null };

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
/** Quita los filtros y deja el texto. */
export const clearFilters = (): void => {
  set({ ...state, duracion: null, categoria: null });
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
  };
}

export const hasFilters = (search: SearchState): boolean =>
  search.duracion !== null || search.categoria !== null;
