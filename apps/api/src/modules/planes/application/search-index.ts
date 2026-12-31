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
  /** «Plan probado». */
  verified: boolean;
  /** La copia de la nota: media sin redondear (`null` sin reseñas) y número de reseñas. */
  ratingAvg: number | null;
  ratingCount: number;
  /** `null` en los planes de la app (y si la cuenta se borró). */
  authorProfileId: string | null;
};

/** Reseñas que necesita un plan para ir delante en «Mejor valorados» (spec 6b §6.3). */
export const BEST_RATED_MIN_COUNT = 3;

export type SearchQuery = {
  q?: string;
  /** Basta con una de ellas. */
  categories?: string[];
  duration?: PlanDurationFilter;
  featured?: boolean;
  /** Solo los planes con «Plan probado». */
  verified?: boolean;
  /** Nota igual o mayor, con al menos una reseña. */
  minRating?: number;
  /** Los planes de estos autores no salen (los creadores que oculta quien busca). */
  excludeAuthors?: string[];
  /**
   * `best_rated`: primero los de `BEST_RATED_MIN_COUNT` reseñas o más, por nota y luego por número
   * de reseñas; después el resto, por usos. Sin él, por relevancia.
   */
  order?: "relevance" | "best_rated";
  cursor?: string;
  limit: number;
};

export type SearchResult = { ids: string[]; nextCursor: string | null };

/**
 * Búsqueda de los planes publicados. Con `q`, por relevancia (título y ciudad pesan más que el
 * resumen, y este más que los nombres de las paradas) y luego por parecido de la ciudad; sin `q`,
 * por usos y luego el más reciente. Sin mayúsculas ni tildes. Con `order: "best_rated"`, la nota
 * manda sobre la relevancia (el texto solo filtra).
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
