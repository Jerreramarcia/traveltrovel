import { sql } from "drizzle-orm";
import {
  boolean,
  customType,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  numeric,
  pgSchema,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const planes = pgSchema("planes");

const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" });

/**
 * Sin claves foráneas a otros esquemas (`perfil`, `viajes`): cada módulo es dueño de sus tablas.
 * `author_profile_id` y `source_trip_id` pueden quedar apuntando a algo borrado.
 */
export const plans = planes.table(
  "plans",
  {
    id: uuid("id").primaryKey(),
    // `profile` o `app`.
    authorKind: text("author_kind").notNull(),
    authorProfileId: uuid("author_profile_id"),
    // Solo los planes de partida (cargados por script).
    slug: text("slug"),
    // `draft`, `in_review`, `published`, `rejected`, `hidden` o `removed` (retirado por moderación).
    status: text("status").notNull(),
    publishedVersion: integer("published_version"),
    // La versión en curso (la publicada o la siguiente, en borrador o en revisión).
    currentVersion: integer("current_version").notNull(),
    featured: boolean("featured").notNull().default(false),
    uses: integer("uses").notNull().default(0),
    // Viaje de origen: un viaje da como mucho un plan de `profile`.
    sourceTripId: uuid("source_trip_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    hiddenAt: timestamp("hidden_at", { withTimezone: true }),
    // «Plan probado»: la revisora que la dio y cuándo.
    verified: boolean("verified").notNull().default(false),
    verifiedBy: uuid("verified_by"),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    // Copia de la nota de `comunidad` (`PlanRatingChanged`): media de las reseñas visibles y cuántas.
    ratingAvg: numeric("rating_avg", { precision: 3, scale: 2, mode: "number" }),
    ratingCount: integer("rating_count").notNull().default(0),
    // Cuándo se calculó la nota copiada (`occurredAt` del evento, tomado con el plan reservado en
    // `comunidad`): una nota calculada antes que esta, que llega tarde, no la pisa.
    ratingUpdatedAt: timestamp("rating_updated_at", { withTimezone: true }),
    // Retirada por moderación: cuándo y por qué (un motivo de las normas). Nunca quién denunció.
    removedAt: timestamp("removed_at", { withTimezone: true }),
    removedReason: text("removed_reason"),
  },
  (t) => [
    uniqueIndex("plans_slug_idx").on(t.slug),
    uniqueIndex("plans_source_trip_idx")
      .on(t.sourceTripId)
      .where(sql`${t.authorKind} = 'profile' and ${t.sourceTripId} is not null`),
    index("plans_author_idx").on(t.authorProfileId),
    index("plans_status_idx").on(t.status),
  ],
);

/** Una versión de un plan: la aprobada no cambia nunca. */
export const planVersions = planes.table(
  "plan_versions",
  {
    planId: uuid("plan_id").notNull(),
    version: integer("version").notNull(),
    // `draft`, `in_review`, `published` o `rejected`.
    state: text("state").notNull(),
    title: text("title").notNull(),
    city: text("city").notNull(),
    // ISO 3166-1 alfa-2.
    country: text("country").notNull(),
    timeZone: text("time_zone").notNull(),
    summary: text("summary").notNull(),
    forWhom: text("for_whom").notNull(),
    categories: jsonb("categories").$type<string[]>().notNull(),
    pace: text("pace").notNull(),
    bestTime: text("best_time").notNull(),
    budgetPerDayEur: integer("budget_per_day_eur"),
    tips: jsonb("tips").$type<string[]>().notNull(),
    checkedOn: date("checked_on", { mode: "string" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    // El autor pidió «Plan probado» con esta versión.
    badgeRequested: boolean("badge_requested").notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.planId, t.version] })],
);

export const planDays = planes.table(
  "plan_days",
  {
    planId: uuid("plan_id").notNull(),
    version: integer("version").notNull(),
    day: integer("day").notNull(),
    title: text("title").notNull(),
    // `{ destination, mode, minutesOneWay, why }` o `null`.
    excursion: jsonb("excursion"),
  },
  (t) => [primaryKey({ columns: [t.planId, t.version, t.day] })],
);

export const planStops = planes.table(
  "plan_stops",
  {
    id: uuid("id").primaryKey(),
    planId: uuid("plan_id").notNull(),
    version: integer("version").notNull(),
    day: integer("day").notNull(),
    position: integer("position").notNull(),
    time: text("time").notNull(),
    durationMinutes: integer("duration_minutes").notNull(),
    name: text("name").notNull(),
    kind: text("kind").notNull(),
    neighborhood: text("neighborhood").notNull(),
    lat: doublePrecision("lat").notNull(),
    lng: doublePrecision("lng").notNull(),
    priceLevel: text("price_level").notNull(),
    isHiddenGem: boolean("is_hidden_gem").notNull(),
    whatToDo: text("what_to_do").notNull(),
    tip: text("tip"),
    // `{ mode, minutes }` o `null`.
    travelToNext: jsonb("travel_to_next"),
    // «Cómo llegar a la siguiente», del autor.
    travelNote: text("travel_note"),
    // Se guardan para comprobar el plan; nunca salen en las respuestas públicas.
    sources: jsonb("sources").$type<string[]>().notNull(),
    // Linaje: el id que tuvo la parada al crearse, el mismo en todas las versiones del plan. Las
    // paradas copiadas a un viaje y los lugares guardados se refieren a ella por él. Sin valor
    // (paradas de antes de la migración 0025), es la propia parada.
    originStopId: uuid("origin_stop_id"),
  },
  (t) => [index("plan_stops_version_idx").on(t.planId, t.version, t.day, t.position)],
);

/**
 * El borrador de una versión que aún no está aprobada. Es tolerante (casi todo puede faltar) y por
 * eso va aparte de `plan_versions`, que exige una parada completa: la versión se escribe al enviar a
 * revisión, con las reglas de enviar. `itinerary` y `selection` son JSON del dominio.
 */
export const planDrafts = planes.table(
  "plan_drafts",
  {
    planId: uuid("plan_id").notNull(),
    version: integer("version").notNull(),
    step: integer("step").notNull(),
    peopleConfirmed: boolean("people_confirmed").notNull(),
    summaryTouched: boolean("summary_touched").notNull().default(false),
    categoriesTouched: boolean("categories_touched").notNull().default(false),
    details: jsonb("details").notNull(),
    itinerary: jsonb("itinerary").notNull(),
    selection: jsonb("selection").notNull(),
    city: text("city").notNull(),
    country: text("country").notNull(),
    timeZone: text("time_zone").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    badgeRequested: boolean("badge_requested").notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.planId, t.version] })],
);

export const planReviews = planes.table(
  "plan_reviews",
  {
    id: uuid("id").primaryKey(),
    planId: uuid("plan_id").notNull(),
    version: integer("version").notNull(),
    // `approved` o `rejected`.
    decision: text("decision").notNull(),
    reasons: jsonb("reasons").notNull(),
    note: text("note"),
    reviewerProfileId: uuid("reviewer_profile_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    // «Plan probado»: `granted`, `denied` o null si no se decidió en esta revisión.
    badgeDecision: text("badge_decision"),
    badgeReason: text("badge_reason"),
  },
  (t) => [index("plan_reviews_plan_idx").on(t.planId, t.version)],
);

/**
 * Fotos y vídeos del viaje que la moderación (o un borrado de cuenta) quitó de un plan: una versión
 * nueva no los puede volver a copiar. Solo ids: `source_media_id` es de `medios`, sin clave foránea.
 */
export const blockedMedia = planes.table(
  "blocked_media",
  {
    planId: uuid("plan_id").notNull(),
    sourceMediaId: uuid("source_media_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.planId, t.sourceMediaId] })],
);

/** Perfiles revisores: se dan con un script, nunca desde la app. */
export const reviewers = planes.table("reviewers", {
  profileId: uuid("profile_id").primaryKey(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Un uso por plan y viaje: así cada viaje suma 1 a `uses` una sola vez. */
export const planUses = planes.table(
  "plan_uses",
  {
    planId: uuid("plan_id").notNull(),
    tripId: uuid("trip_id").notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.planId, t.tripId] })],
);

/**
 * Las `Idempotency-Key` de «usar un plan»: repetir una en 24 h devuelve la misma respuesta.
 * `response` es null mientras la petición que la reservó sigue en marcha.
 */
export const useRequests = planes.table(
  "use_requests",
  {
    profileId: uuid("profile_id").notNull(),
    key: uuid("key").notNull(),
    response: jsonb("response").$type<{ tripId: string }>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.profileId, t.key] })],
);

/**
 * Índice de búsqueda de los planes publicados (lo rellena la aprobación). `document` lleva la
 * configuración `es_unaccent`: título y ciudad con peso A, resumen B y nombres de las paradas C.
 * `city_norm` es la ciudad sin tildes ni mayúsculas, con índice de trigramas.
 */
export const planSearch = planes.table(
  "plan_search",
  {
    planId: uuid("plan_id").primaryKey(),
    document: tsvector("document").notNull(),
    cityNorm: text("city_norm").notNull(),
    categories: text("categories").array().notNull(),
    days: integer("days").notNull(),
    featured: boolean("featured").notNull(),
    uses: integer("uses").notNull(),
    publishedAt: timestamp("published_at", { withTimezone: true }).notNull(),
    verified: boolean("verified").notNull().default(false),
    ratingAvg: numeric("rating_avg", { precision: 3, scale: 2, mode: "number" }),
    ratingCount: integer("rating_count").notNull().default(0),
    // Para dejar fuera a los creadores que oculta quien busca. Null en los planes de la app.
    authorProfileId: uuid("author_profile_id"),
  },
  (t) => [
    index("plan_search_document_idx").using("gin", t.document),
    index("plan_search_city_trgm_idx").using("gin", sql`${t.cityNorm} gin_trgm_ops`),
  ],
);
