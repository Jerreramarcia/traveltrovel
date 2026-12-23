import { bigint, date, index, integer, pgSchema, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const cartera = pgSchema("cartera");

/**
 * Sin claves foráneas a otros esquemas (`viajes`, `perfil`): cada módulo es dueño de sus tablas.
 * Sin `version`: las reservas no se editan sin red. Fechas y horas locales tal como vienen en la
 * reserva, sin zona (`date` en modo texto y `HH:mm` en `text`).
 */
export const bookings = cartera.table(
  "bookings",
  {
    id: uuid("id").primaryKey(),
    tripId: uuid("trip_id").notNull(),
    // Quien decide quién ve una privada; `null` en las del grupo de una cuenta borrada.
    ownerProfileId: uuid("owner_profile_id"),
    // group | private: lo valida la capa de aplicación.
    visibility: text("visibility").notNull(),
    // flight | lodging | transport | activity | other
    kind: text("kind").notNull(),
    title: text("title").notNull(),
    startDate: date("start_date", { mode: "string" }).notNull(),
    startTime: text("start_time"),
    endDate: date("end_date", { mode: "string" }),
    endTime: text("end_time"),
    locator: text("locator"),
    notes: text("notes"),
    // Dato informativo en unidades menores; los dos a la vez o ninguno.
    priceMinor: bigint("price_minor", { mode: "number" }),
    priceCurrency: text("price_currency"),
    codeText: text("code_text"),
    // qr | aztec | pdf417 | other
    codeFormat: text("code_format"),
    createdBy: uuid("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("bookings_trip_start_date_idx").on(t.tripId, t.startDate),
    index("bookings_owner_profile_idx").on(t.ownerProfileId),
    index("bookings_created_by_idx").on(t.createdBy),
  ],
);

/** Los bytes van en R2 (`FileStorage`) bajo `storage_key`; aquí solo lo que se lista. */
export const bookingFiles = cartera.table(
  "booking_files",
  {
    id: uuid("id").primaryKey(),
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => bookings.id, { onDelete: "cascade" }),
    storageKey: text("storage_key").notNull(),
    // image/jpeg | image/png | application/pdf
    contentType: text("content_type").notNull(),
    size: integer("size").notNull(),
    position: integer("position").notNull(),
  },
  (t) => [index("booking_files_booking_idx").on(t.bookingId, t.position)],
);
