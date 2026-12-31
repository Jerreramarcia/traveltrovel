import {
  boolean,
  doublePrecision,
  index,
  integer,
  pgSchema,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

export const medios = pgSchema("medios");

/**
 * Sin claves foráneas a otros esquemas (`viajes`, `perfil`): cada módulo es dueño de sus tablas.
 * `stop_id` puede quedar apuntando a una parada borrada: se lee como «sin parada». `taken_at` es
 * la hora local de la cámara, sin zona.
 */
export const photos = medios.table(
  "photos",
  {
    id: uuid("id").primaryKey(),
    tripId: uuid("trip_id").notNull(),
    // `null` si la cuenta que la subió se borró.
    uploadedBy: uuid("uploaded_by"),
    dayNumber: integer("day_number"),
    stopId: uuid("stop_id"),
    // Recuerdo al que pertenece, si tiene uno.
    memoryId: uuid("memory_id"),
    takenAt: timestamp("taken_at", { mode: "string" }),
    // Los bytes van en R2 (`FileStorage`) bajo estas claves.
    storageKey: text("storage_key").notNull(),
    thumbKey: text("thumb_key").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    size: integer("size").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    // Cómo se colocó al subirla: `gps`, `time` o `manual`. Null en las de antes de la 6b (cuenta
    // como `manual`). Nunca se guardan coordenadas.
    placedBy: text("placed_by"),
  },
  (t) => [
    index("photos_trip_taken_at_idx").on(t.tripId, t.takenAt),
    index("photos_uploaded_by_idx").on(t.uploadedBy),
    index("photos_memory_idx").on(t.memoryId),
  ],
);

/**
 * Vídeos del viaje, sin claves foráneas (como `photos`). `memory_id` es del recuerdo al que
 * pertenece, si tiene uno. El vídeo guardado ya no lleva ubicación ni otros metadatos.
 */
export const videos = medios.table(
  "videos",
  {
    id: uuid("id").primaryKey(),
    tripId: uuid("trip_id").notNull(),
    // `null` si la cuenta que lo subió se borró.
    uploadedBy: uuid("uploaded_by"),
    memoryId: uuid("memory_id"),
    // `false` hasta que llega el vídeo (segundo paso); entonces `storage_key` ya no es null.
    ready: boolean("ready").notNull().default(false),
    dayNumber: integer("day_number"),
    stopId: uuid("stop_id"),
    takenAt: timestamp("taken_at", { mode: "string" }),
    durationSeconds: doublePrecision("duration_seconds").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    size: integer("size").notNull(),
    storageKey: text("storage_key"),
    posterKey: text("poster_key").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("videos_trip_idx").on(t.tripId),
    index("videos_uploaded_by_idx").on(t.uploadedBy),
    index("videos_memory_idx").on(t.memoryId),
  ],
);

/**
 * Recuerdos del diario del viaje: una nota opcional con sus fotos o su vídeo, del grupo o privada
 * (solo su autor). Sin claves foráneas, como el resto de `medios`.
 */
export const memories = medios.table(
  "memories",
  {
    id: uuid("id").primaryKey(),
    tripId: uuid("trip_id").notNull(),
    // `null` si la cuenta de su autor se borró.
    authorProfileId: uuid("author_profile_id"),
    note: text("note"),
    dayNumber: integer("day_number").notNull(),
    stopId: uuid("stop_id"),
    // `group` o `private`.
    visibility: text("visibility").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("memories_trip_idx").on(t.tripId),
    index("memories_author_idx").on(t.authorProfileId),
  ],
);

/**
 * Fotos y vídeos propios de un plan (copiados del viaje o difuminados), por versión. Los bytes van
 * en R2 bajo `plans/<plan>/<versión>/<id>`. Sin claves foráneas: `planes` es dueño de los planes.
 */
export const planMedia = medios.table(
  "plan_media",
  {
    id: uuid("id").primaryKey(),
    planId: uuid("plan_id").notNull(),
    version: integer("version").notNull(),
    stopId: uuid("stop_id"),
    // `photo` o `video`.
    kind: text("kind").notNull(),
    storageKey: text("storage_key").notNull(),
    thumbOrPosterKey: text("thumb_or_poster_key").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    durationSeconds: doublePrecision("duration_seconds"),
    size: integer("size").notNull(),
    position: integer("position").notNull(),
    // Medio del viaje de donde se copió (`null` en las fotos difuminadas nuevas).
    sourceMediaId: uuid("source_media_id"),
    // Foto del viaje de la que sale una copia difuminada.
    blurredFrom: uuid("blurred_from"),
    // `none`, `blurred` o `permission`.
    people: text("people").notNull().default("none"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("plan_media_plan_version_idx").on(t.planId, t.version),
    // Para quitar de todos los planes las fotos de una cuenta borrada (`listBySources`).
    index("plan_media_source_idx").on(t.sourceMediaId),
    index("plan_media_blurred_from_idx").on(t.blurredFrom),
  ],
);

/**
 * Claves de R2 cuyo borrado falló tras los reintentos: el siguiente borrado las barre (sin cron).
 * Solo claves; no guardan nada del contenido.
 */
export const pendingDeletions = medios.table("pending_deletions", {
  key: text("key").primaryKey(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
