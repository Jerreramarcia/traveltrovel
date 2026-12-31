import {
  and,
  arrayOverlaps,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  not,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import {
  BEST_RATED_MIN_COUNT,
  decodeCursor,
  encodeCursor,
  type SearchDocument,
  type SearchIndex,
  type SearchQuery,
  type SearchResult,
} from "../application/search-index.js";
import { planSearch } from "./schema.js";

/** Configuración de texto de la migración `planes_extensiones_busqueda`. */
const CONFIG = sql`'public.es_unaccent'::regconfig`;

/** Búsqueda de texto completo (`es_unaccent`) y trigramas de la ciudad en Postgres. */
export class PostgresSearchIndex implements SearchIndex {
  constructor(private readonly db: PostgresJsDatabase) {}

  async upsert(planId: string, doc: SearchDocument): Promise<void> {
    const headline = `${doc.title} ${doc.city}`;
    const body = `${doc.summary} ${doc.country}`;
    const stops = doc.stopNames.join(" ");
    const document = sql`setweight(to_tsvector(${CONFIG}, ${headline}::text), 'A') || setweight(to_tsvector(${CONFIG}, ${body}::text), 'B') || setweight(to_tsvector(${CONFIG}, ${stops}::text), 'C')`;
    const values = {
      document,
      cityNorm: sql`lower(unaccent(${doc.city}::text))`,
      categories: doc.categories,
      days: doc.days,
      featured: doc.featured,
      uses: doc.uses,
      publishedAt: doc.publishedAt,
      verified: doc.verified,
      ratingAvg: doc.ratingAvg,
      ratingCount: doc.ratingCount,
      authorProfileId: doc.authorProfileId,
    };
    await this.db
      .insert(planSearch)
      .values({ planId, ...values })
      .onConflictDoUpdate({ target: planSearch.planId, set: values });
  }

  async remove(planId: string): Promise<void> {
    await this.db.delete(planSearch).where(eq(planSearch.planId, planId));
  }

  async search(query: SearchQuery): Promise<SearchResult> {
    const filters: SQL[] = [];
    if (query.categories && query.categories.length > 0) {
      filters.push(arrayOverlaps(planSearch.categories, query.categories));
    }
    if (query.duration === "4+") filters.push(gte(planSearch.days, 4));
    else if (query.duration) filters.push(eq(planSearch.days, Number(query.duration)));
    if (query.featured !== undefined) filters.push(eq(planSearch.featured, query.featured));
    if (query.verified !== undefined) filters.push(eq(planSearch.verified, query.verified));
    if (query.minRating !== undefined) {
      filters.push(gte(planSearch.ratingCount, 1), gte(planSearch.ratingAvg, query.minRating));
    }
    if (query.excludeAuthors && query.excludeAuthors.length > 0) {
      const excluded = or(
        isNull(planSearch.authorProfileId),
        not(inArray(planSearch.authorProfileId, query.excludeAuthors)),
      );
      if (excluded) filters.push(excluded);
    }

    const order: SQL[] = [];
    if (query.order === "best_rated") {
      // Primero los de suficientes reseñas, por nota y número; después el resto, por usos.
      const enough = sql`(${planSearch.ratingCount} >= ${BEST_RATED_MIN_COUNT})`;
      order.push(
        sql`${enough} desc`,
        sql`case when ${enough} then ${planSearch.ratingAvg} end desc nulls last`,
        sql`case when ${enough} then ${planSearch.ratingCount} end desc nulls last`,
      );
    }
    if (query.q !== undefined) {
      // `websearch_to_tsquery` nunca falla con la sintaxis de la persona: la trata como texto.
      const tsquery = sql`websearch_to_tsquery(${CONFIG}, ${query.q}::text)`;
      const normalized = sql`lower(unaccent(${query.q}::text))`;
      filters.push(
        sql`(${planSearch.document} @@ ${tsquery} or ${planSearch.cityNorm} % ${normalized})`,
      );
      if (query.order !== "best_rated") {
        order.push(
          sql`ts_rank(${planSearch.document}, ${tsquery}) desc`,
          sql`similarity(${planSearch.cityNorm}, ${normalized}) desc`,
        );
      }
    }
    const offset = decodeCursor(query.cursor);
    const rows = await this.db
      .select({ id: planSearch.planId })
      .from(planSearch)
      .where(and(...filters))
      .orderBy(
        ...order,
        desc(planSearch.uses),
        desc(planSearch.publishedAt),
        asc(planSearch.planId),
      )
      .limit(query.limit + 1)
      .offset(offset);
    const page = rows.slice(0, query.limit);
    return {
      ids: page.map((r) => r.id),
      nextCursor: rows.length > query.limit ? encodeCursor(offset + query.limit) : null,
    };
  }
}
