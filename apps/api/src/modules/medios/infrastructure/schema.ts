import { index, integer, pgSchema, text, timestamp, uuid } from "drizzle-orm/pg-core";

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
    takenAt: timestamp("taken_at", { mode: "string" }),
    // Los bytes van en R2 (`FileStorage`) bajo estas claves.
    storageKey: text("storage_key").notNull(),
    thumbKey: text("thumb_key").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    size: integer("size").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("photos_trip_taken_at_idx").on(t.tripId, t.takenAt),
    index("photos_uploaded_by_idx").on(t.uploadedBy),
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
