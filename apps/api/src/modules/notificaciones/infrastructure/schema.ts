import { desc } from "drizzle-orm";
import { index, jsonb, pgSchema, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const notificaciones = pgSchema("notificaciones");

/** Sin claves foráneas a otros esquemas: cada módulo es dueño de sus tablas. */
export const notifications = notificaciones.table(
  "notifications",
  {
    id: uuid("id").primaryKey(),
    recipientProfileId: uuid("recipient_profile_id").notNull(),
    // member_joined | member_left | ...: lo valida la capa de aplicación.
    type: text("type").notNull(),
    tripId: uuid("trip_id"),
    // El plan de los avisos de planes y de comunidad (desde la 6b); nulo en el resto.
    planId: uuid("plan_id"),
    tripName: text("trip_name").notNull(),
    actorProfileId: uuid("actor_profile_id"),
    actorName: text("actor_name"),
    // traveler | spender | viewer
    role: text("role"),
    // { text, amount, count, subjectName, kind, stopId } de algunos avisos; nulo en el resto. Los de
    // antes de la 6b no llevan `kind` ni `stopId`: el repositorio los lee como nulos.
    detail: jsonb("detail"),
    // La cuenta cuyo nombre va en `detail.subjectName`; solo para anonimizarlo al borrarla.
    subjectProfileId: uuid("subject_profile_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    readAt: timestamp("read_at", { withTimezone: true }),
  },
  (t) => [
    index("notifications_recipient_created_idx").on(
      t.recipientProfileId,
      desc(t.createdAt),
      desc(t.id),
    ),
    index("notifications_actor_idx").on(t.actorProfileId),
    index("notifications_subject_idx").on(t.subjectProfileId),
  ],
);
