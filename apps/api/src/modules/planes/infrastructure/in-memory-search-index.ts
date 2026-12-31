import { matchesDuration } from "../domain/plan.js";
import {
  BEST_RATED_MIN_COUNT,
  decodeCursor,
  encodeCursor,
  type SearchDocument,
  type SearchIndex,
  type SearchQuery,
  type SearchResult,
} from "../application/search-index.js";

/** Minúsculas y sin tildes: lo mismo que hace `es_unaccent` en Postgres. */
export const normalizeText = (text: string): string =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

const tokensOf = (text: string): string[] =>
  normalizeText(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t.length > 0);

/** Los trigramas de `pg_trgm`: cada palabra con dos espacios delante y uno detrás. */
function trigrams(text: string): Set<string> {
  const out = new Set<string>();
  for (const word of tokensOf(text)) {
    const padded = `  ${word} `;
    for (let i = 0; i + 3 <= padded.length; i++) out.add(padded.slice(i, i + 3));
  }
  return out;
}

/** `similarity()` de `pg_trgm`. */
export function trigramSimilarity(a: string, b: string): number {
  const x = trigrams(a);
  const y = trigrams(b);
  if (x.size === 0 || y.size === 0) return 0;
  let shared = 0;
  for (const t of x) if (y.has(t)) shared++;
  return shared / (x.size + y.size - shared);
}

/** Umbral por defecto de `pg_trgm` (`similarity_threshold`). */
const SIMILARITY_THRESHOLD = 0.3;
// Pesos por defecto de `ts_rank`: A, B y C.
const WEIGHT = { A: 1, B: 0.4, C: 0.2 } as const;

type Entry = {
  doc: SearchDocument;
  weighted: { token: string; weight: number }[];
  cityNorm: string;
};

/** Una palabra de la consulta casa con una del documento si una empieza por la otra (el «stem»). */
const wordMatches = (query: string, word: string): boolean =>
  word.startsWith(query) || (query.length >= 4 && query.startsWith(word));

/**
 * Adaptador en memoria con el mismo contrato que Postgres. Sin stemming real: una palabra casa
 * con otra si una es prefijo de la otra.
 */
export class InMemorySearchIndex implements SearchIndex {
  private readonly entries = new Map<string, Entry>();

  upsert(planId: string, doc: SearchDocument): Promise<void> {
    const weighted = [
      ...tokensOf(`${doc.title} ${doc.city}`).map((token) => ({ token, weight: WEIGHT.A })),
      ...tokensOf(`${doc.summary} ${doc.country}`).map((token) => ({ token, weight: WEIGHT.B })),
      ...tokensOf(doc.stopNames.join(" ")).map((token) => ({ token, weight: WEIGHT.C })),
    ];
    this.entries.set(planId, { doc: { ...doc }, weighted, cityNorm: normalizeText(doc.city) });
    return Promise.resolve();
  }

  remove(planId: string): Promise<void> {
    this.entries.delete(planId);
    return Promise.resolve();
  }

  search(query: SearchQuery): Promise<SearchResult> {
    const words = query.q === undefined ? [] : tokensOf(query.q);
    const hasText = query.q !== undefined;
    const rows: { id: string; rank: number; sim: number; entry: Entry }[] = [];
    for (const [id, entry] of this.entries) {
      const { doc } = entry;
      if (query.categories && !query.categories.some((c) => doc.categories.includes(c))) continue;
      if (query.duration && !matchesDuration(doc.days, query.duration)) continue;
      if (query.featured !== undefined && doc.featured !== query.featured) continue;
      if (query.verified !== undefined && doc.verified !== query.verified) continue;
      if (
        query.minRating !== undefined &&
        (doc.ratingCount < 1 || doc.ratingAvg === null || doc.ratingAvg < query.minRating)
      ) {
        continue;
      }
      if (
        doc.authorProfileId !== null &&
        (query.excludeAuthors ?? []).includes(doc.authorProfileId)
      ) {
        continue;
      }
      let rank = 0;
      let sim = 0;
      if (hasText) {
        const best = words.map((w) =>
          entry.weighted.reduce(
            (max, e) => (wordMatches(w, e.token) ? Math.max(max, e.weight) : max),
            0,
          ),
        );
        const textMatch = words.length > 0 && best.every((w) => w > 0);
        sim = trigramSimilarity(query.q as string, doc.city);
        if (!textMatch && sim < SIMILARITY_THRESHOLD) continue;
        rank = textMatch ? best.reduce((a, b) => a + b, 0) : 0;
      }
      rows.push({ id, rank, sim, entry });
    }
    const bestRated = query.order === "best_rated";
    const tier = (d: SearchDocument) => (d.ratingCount >= BEST_RATED_MIN_COUNT ? 0 : 1);
    /** En «Mejor valorados», los de suficientes reseñas por nota y número; el resto, por usos. */
    const byRating = (a: SearchDocument, b: SearchDocument) =>
      tier(a) - tier(b) ||
      (tier(a) === 0
        ? (b.ratingAvg ?? 0) - (a.ratingAvg ?? 0) || b.ratingCount - a.ratingCount
        : 0);
    rows.sort(
      (a, b) =>
        (bestRated ? byRating(a.entry.doc, b.entry.doc) : 0) ||
        (bestRated ? 0 : b.rank - a.rank) ||
        (bestRated ? 0 : b.sim - a.sim) ||
        b.entry.doc.uses - a.entry.doc.uses ||
        b.entry.doc.publishedAt.getTime() - a.entry.doc.publishedAt.getTime() ||
        a.id.localeCompare(b.id),
    );
    const offset = decodeCursor(query.cursor);
    const page = rows.slice(offset, offset + query.limit);
    return Promise.resolve({
      ids: page.map((r) => r.id),
      nextCursor: offset + query.limit < rows.length ? encodeCursor(offset + query.limit) : null,
    });
  }
}
