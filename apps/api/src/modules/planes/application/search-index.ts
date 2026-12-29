import type { PlanDurationFilter } from "../domain/plan.js";

/** Lo que se indexa de un plan publicado (lo rellena la aprobación y la carga de los de partida). */
export type SearchDocument = {
  title: string;
  city: string;
  country: string;
  summary: string;
  /** Nombres de las paradas de todos los días. */
  stopNames: string[];
  categories: string[];
  days: number;
  featured: boolean;
  uses: number;
  publishedAt: Date;
};

export type SearchQuery = {
  q?: string;
  /** Basta con una de ellas. */
  categories?: string[];
  duration?: PlanDurationFilter;
  featured?: boolean;
  cursor?: string;
  limit: number;
};

export type SearchResult = { ids: string[]; nextCursor: string | null };

/**
 * Búsqueda de los planes publicados. Con `q`, por relevancia (título y ciudad pesan más que el
 * resumen, y este más que los nombres de las paradas) y luego por parecido de la ciudad; sin `q`,
 * por usos y luego el más reciente. Sin mayúsculas ni tildes.
 */
export interface SearchIndex {
  /** Crea o reemplaza el documento del plan. */
  upsert(planId: string, doc: SearchDocument): Promise<void>;
  remove(planId: string): Promise<void>;
  search(query: SearchQuery): Promise<SearchResult>;
}

/** El cursor es opaco para quien llama: aquí, la posición en la lista. */
export function decodeCursor(cursor: string | undefined): number {
  if (cursor === undefined) return 0;
  const match = /^o(\d{1,6})$/.exec(cursor);
  return match ? Number(match[1]) : 0;
}

export const encodeCursor = (offset: number): string => `o${String(offset)}`;
