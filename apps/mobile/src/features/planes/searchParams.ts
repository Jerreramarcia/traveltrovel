import type { PlanCategory, PlanDuration } from "./api";
import { CATEGORIES } from "./categories";
import type { SearchState } from "./searchFilters";

const DURATIONS: readonly string[] = ["1", "2", "3", "4+"];

/**
 * Lo que un enlace dice de la búsqueda (`/buscar?q=lisboa&duracion=3&categoria=cultura`). Lo que no
 * es un valor conocido se ignora; sin nada, `undefined` (la búsqueda sigue como estaba).
 */
export function searchFromParams(params: {
  q?: string | undefined;
  duracion?: string | undefined;
  categoria?: string | undefined;
}): Partial<SearchState> | undefined {
  const initial: Partial<SearchState> = {};
  if (params.q !== undefined) initial.q = params.q;
  if (params.duracion !== undefined && DURATIONS.includes(params.duracion)) {
    initial.duracion = params.duracion as PlanDuration;
  }
  const category = CATEGORIES.find((id) => id === params.categoria);
  if (category !== undefined) initial.categoria = category satisfies PlanCategory;
  return Object.keys(initial).length === 0 ? undefined : initial;
}
