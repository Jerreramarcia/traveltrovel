import {
  doublePrecision,
  index,
  pgSchema,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

export const guardados = pgSchema("guardados");

/**
 * Sin claves foráneas a otros esquemas (`planes`, `perfil`, `viajes`): cada módulo es dueño de sus
 * tablas. Un plan guardado que se borra o se oculta no rompe nada: la lectura lo salta.
 */
export const savedPlans = guardados.table(
  "saved_plans",
  {
    profileId: uuid("profile_id").notNull(),
    planId: uuid("plan_id").notNull(),
    savedAt: timestamp("saved_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.profileId, t.planId] }),
    index("saved_plans_plan_idx").on(t.planId),
  ],
);

/** Copia de los datos de la parada: el lugar sigue aunque el plan se borre. */
export const savedPlaces = guardados.table(
  "saved_places",
  {
    id: uuid("id").primaryKey(),
    profileId: uuid("profile_id").notNull(),
    planId: uuid("plan_id").notNull(),
    stopId: uuid("stop_id").notNull(),
    planTitle: text("plan_title").notNull(),
    name: text("name").notNull(),
    kind: text("kind").notNull(),
    neighborhood: text("neighborhood").notNull(),
    lat: doublePrecision("lat").notNull(),
    lng: doublePrecision("lng").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("saved_places_stop_uq").on(t.profileId, t.planId, t.stopId)],
);

export const lists = guardados.table(
  "lists",
  {
    id: uuid("id").primaryKey(),
    // Quien la creó.
    profileId: uuid("profile_id").notNull(),
    name: text("name").notNull(),
    // private | trip | public: lo valida la capa de aplicación.
    visibility: text("visibility").notNull(),
    tripId: uuid("trip_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    // La retiró la moderación: ya no vuelve a ser pública (fase 6b).
    moderatedAt: timestamp("moderated_at", { withTimezone: true }),
  },
  (t) => [index("lists_profile_idx").on(t.profileId), index("lists_trip_idx").on(t.tripId)],
);

export const listItems = guardados.table(
  "list_items",
  {
    id: uuid("id").primaryKey(),
    listId: uuid("list_id")
      .notNull()
      .references(() => lists.id, { onDelete: "cascade" }),
    planId: uuid("plan_id"),
    placeId: uuid("place_id").references(() => savedPlaces.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("list_items_plan_uq").on(t.listId, t.planId),
    unique("list_items_place_uq").on(t.listId, t.placeId),
    index("list_items_place_idx").on(t.placeId),
  ],
);
