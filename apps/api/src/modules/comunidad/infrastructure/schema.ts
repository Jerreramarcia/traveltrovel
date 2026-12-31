import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  index,
  integer,
  pgSchema,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const comunidad = pgSchema("comunidad");

/**
 * Sin claves foráneas a otros esquemas (`planes`, `perfil`, `viajes`): cada módulo es dueño de sus
 * tablas. La reseña guarda la copia del viaje con el que se usó el plan: si el viaje se borra,
 * sigue. Una por persona y plan: el índice único deja entrar solo a una de dos peticiones a la vez.
 */
export const reviews = comunidad.table(
  "reviews",
  {
    id: uuid("id").primaryKey(),
    planId: uuid("plan_id").notNull(),
    authorProfileId: uuid("author_profile_id").notNull(),
    tripId: uuid("trip_id").notNull(),
    tripStartDate: date("trip_start_date").notNull(),
    tripEndDate: date("trip_end_date").notNull(),
    tripTimeZone: text("trip_time_zone").notNull(),
    planVersion: integer("plan_version"),
    stars: smallint("stars").notNull(),
    // De `REVIEW_TAGS`: lo valida la capa de aplicación.
    tags: text("tags").array().notNull().default([]),
    text: text("text"),
    // visible | hidden: lo valida la capa de aplicación.
    status: text("status").notNull().default("visible"),
    deletedByAuthor: boolean("deleted_by_author").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    editedAt: timestamp("edited_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("reviews_plan_author_uq").on(t.planId, t.authorProfileId),
    index("reviews_plan_created_idx").on(t.planId, t.createdAt, t.id),
    index("reviews_author_created_idx").on(t.authorProfileId, t.createdAt),
  ],
);

/**
 * Fotos de reseña: subidas y pendientes (`review_id` nulo, 24 h, solo para quien la subió) o ya de
 * una reseña. Las claves de R2 las escribe `medios`; las filas son de aquí.
 */
export const reviewMedia = comunidad.table(
  "review_media",
  {
    id: uuid("id").primaryKey(),
    reviewId: uuid("review_id").references(() => reviews.id, { onDelete: "cascade" }),
    uploaderProfileId: uuid("uploader_profile_id").notNull(),
    // none | blurred | permission: lo valida la capa de aplicación.
    people: text("people").notNull(),
    mainKey: text("main_key").notNull(),
    previewKey: text("preview_key").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    position: integer("position").notNull().default(0),
    // La foto del álbum de la que salió la copia (`medios.photos.id`, sin FK entre módulos); null
    // en una subida y en las filas de antes de la fase 6b.
    sourceMediaId: uuid("source_media_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("review_media_review_idx").on(t.reviewId),
    index("review_media_uploader_idx").on(t.uploaderProfileId, t.createdAt),
    index("review_media_source_idx").on(t.sourceMediaId),
  ],
);

/** Quién oculta a qué creador: sus planes y sus reseñas no le salen. */
export const hiddenCreators = comunidad.table(
  "hidden_creators",
  {
    profileId: uuid("profile_id").notNull(),
    hiddenProfileId: uuid("hidden_profile_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.profileId, t.hiddenProfileId] }),
    index("hidden_creators_hidden_idx").on(t.hiddenProfileId),
  ],
);

/**
 * Registro de reseñas creadas, también de las que su autor borró después: de aquí salen el tope de
 * 20 al día (borrar y volver a escribir no libera sitio) y si es la primera vez que esa persona
 * reseña ese plan (solo entonces se avisa al creador). No se purga: la segunda pregunta necesita
 * todo el historial, y crece como mucho 20 filas por persona y día.
 */
export const reviewCreations = comunidad.table(
  "review_creations",
  {
    profileId: uuid("profile_id").notNull(),
    planId: uuid("plan_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("review_creations_profile_created_idx").on(t.profileId, t.createdAt)],
);

/**
 * Denuncias. Una abierta por persona y cosa: el índice único (parcial, solo las abiertas) deja
 * entrar solo una de dos peticiones a la vez, y algo que vuelve tras una retirada se puede denunciar
 * otra vez. `plan_id` es el plan de la cosa (`null` en una lista). Quién denunció solo se usa para
 * agrupar y para el aviso «Hemos revisado tu denuncia»: ninguna respuesta lo lleva.
 */
export const reports = comunidad.table(
  "reports",
  {
    id: uuid("id").primaryKey(),
    reporterProfileId: uuid("reporter_profile_id").notNull(),
    // plan | plan_media | review | list: lo valida la capa de aplicación.
    targetType: text("target_type").notNull(),
    targetId: uuid("target_id").notNull(),
    planId: uuid("plan_id"),
    reason: text("reason").notNull(),
    text: text("text"),
    // open | actioned | dismissed.
    status: text("status").notNull().default("open"),
    decidedBy: uuid("decided_by"),
    // hide | dismiss | revoke_badge.
    action: text("action"),
    decisionReason: text("decision_reason"),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("reports_open_reporter_target_uq")
      .on(t.reporterProfileId, t.targetType, t.targetId)
      .where(sql`${t.status} = 'open'`),
    index("reports_status_target_idx").on(t.status, t.targetType, t.targetId),
    index("reports_reporter_created_idx").on(t.reporterProfileId, t.createdAt),
  ],
);

/** «Avisar de un cambio» en una parada de un plan, de quien viajó con él. */
export const stopNotices = comunidad.table(
  "stop_notices",
  {
    id: uuid("id").primaryKey(),
    planId: uuid("plan_id").notNull(),
    stopId: uuid("stop_id").notNull(),
    profileId: uuid("profile_id").notNull(),
    // closed | hours | price | other.
    kind: text("kind").notNull(),
    text: text("text"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("stop_notices_profile_created_idx").on(t.profileId, t.createdAt),
    index("stop_notices_plan_idx").on(t.planId),
  ],
);

/**
 * Los «¿Qué tal fue?» ya enviados: uno por viaje, plan y persona. La clave primaria deja entrar solo
 * uno aunque dos ejecuciones del cron coincidan.
 */
export const reviewPrompts = comunidad.table(
  "review_prompts",
  {
    tripId: uuid("trip_id").notNull(),
    planId: uuid("plan_id").notNull(),
    profileId: uuid("profile_id").notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.tripId, t.planId, t.profileId] }),
    index("review_prompts_profile_idx").on(t.profileId),
    // Para borrarlos con su plan.
    index("review_prompts_plan_idx").on(t.planId),
  ],
);
