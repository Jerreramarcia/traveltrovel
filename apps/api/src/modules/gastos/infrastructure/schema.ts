import {
  bigint,
  date,
  index,
  integer,
  jsonb,
  pgSchema,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

export const gastos = pgSchema("gastos");

/**
 * Sin claves foráneas a otros esquemas (`viajes`, `grupo`, `perfil`): cada módulo es dueño de
 * sus tablas. Los importes son enteros en unidades menores (`bigint` en modo `number`: los
 * importes son enteros seguros). `rate` va en `text`: es un decimal de 12 decimales y así
 * vuelve exactamente igual que lo guarda el dominio, sin pasar por `number`.
 */
export const expenses = gastos.table(
  "expenses",
  {
    id: uuid("id").primaryKey(),
    tripId: uuid("trip_id").notNull(),
    // Sube 1 en cada edición; la cola sin red edita y borra sobre una versión.
    version: integer("version").notNull().default(1),
    description: text("description").notNull(),
    // food | activities | transport | lodging: lo valida la capa de aplicación.
    category: text("category").notNull(),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    currency: text("currency").notNull(),
    // El importe en la moneda del viaje.
    convertedMinor: bigint("converted_minor", { mode: "number" }).notNull(),
    convertedCurrency: text("converted_currency").notNull(),
    // Con la divisa del viaje: rate es "1" y rateDate nulo. Con importe cobrado a mano (manual):
    // ambos nulos. Con tipo del proveedor: el cruzado y el día que lo publicó.
    rate: text("rate"),
    rateDate: date("rate_date", { mode: "string" }),
    // provider | manual
    rateSource: text("rate_source").notNull(),
    spentAt: timestamp("spent_at", { withTimezone: true }).notNull(),
    paidBy: uuid("paid_by").notNull(),
    stopId: uuid("stop_id"),
    // equal | exact
    splitMode: text("split_mode").notNull(),
    createdBy: uuid("created_by").notNull(),
    updatedBy: uuid("updated_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("expenses_trip_spent_at_idx").on(t.tripId, t.spentAt.desc())],
);

export const expenseShares = gastos.table(
  "expense_shares",
  {
    expenseId: uuid("expense_id")
      .notNull()
      .references(() => expenses.id, { onDelete: "cascade" }),
    participantId: uuid("participant_id").notNull(),
    position: integer("position").notNull(),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    convertedMinor: bigint("converted_minor", { mode: "number" }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.expenseId, t.participantId] }),
    index("expense_shares_participant_idx").on(t.participantId),
  ],
);

export const settlements = gastos.table(
  "settlements",
  {
    id: uuid("id").primaryKey(),
    tripId: uuid("trip_id").notNull(),
    fromParticipantId: uuid("from_participant_id").notNull(),
    toParticipantId: uuid("to_participant_id").notNull(),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    currency: text("currency").notNull(),
    // cash | transfer | other
    method: text("method").notNull(),
    // Cuándo se pagó (lo manda la app si se apuntó sin red). Las filas anteriores toman
    // `created_at`. El default cubre al Worker anterior mientras se despliega, que no la manda.
    recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
    createdBy: uuid("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("settlements_trip_id_idx").on(t.tripId)],
);

/**
 * Lápidas de los gastos borrados: con ellas editar o borrar sin red un gasto que ya no está da 410
 * con quién lo borró, y su id no se puede volver a crear. `deleted_by_profile_id` queda en null
 * al borrar esa cuenta.
 */
export const expenseTombstones = gastos.table(
  "expense_tombstones",
  {
    id: uuid("id").primaryKey(),
    tripId: uuid("trip_id").notNull(),
    deletedByProfileId: uuid("deleted_by_profile_id"),
    deletedAt: timestamp("deleted_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    index("expense_tombstones_trip_id_idx").on(t.tripId),
    index("expense_tombstones_deleted_by_idx").on(t.deletedByProfileId),
  ],
);

/** Tipos del BCE de un día: base EUR, valores en texto. */
export const exchangeRates = gastos.table("exchange_rates", {
  date: date("date", { mode: "string" }).primaryKey(),
  rates: jsonb("rates").$type<Record<string, string>>().notNull(),
  publishedDate: date("published_date", { mode: "string" }).notNull(),
});

export const reminders = gastos.table(
  "reminders",
  {
    tripId: uuid("trip_id").notNull(),
    debtorId: uuid("debtor_id").notNull(),
    creditorId: uuid("creditor_id").notNull(),
    lastSentAt: timestamp("last_sent_at", { withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.tripId, t.debtorId, t.creditorId] })],
);

/** Contador diario de lecturas de ticket por perfil. */
export const receiptReads = gastos.table(
  "receipt_reads",
  {
    profileId: uuid("profile_id").notNull(),
    day: date("day", { mode: "string" }).notNull(),
    count: integer("count").notNull(),
  },
  (t) => [primaryKey({ columns: [t.profileId, t.day] })],
);
