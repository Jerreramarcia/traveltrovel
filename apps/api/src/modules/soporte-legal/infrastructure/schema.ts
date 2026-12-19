import { pgSchema, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const soporteLegal = pgSchema("soporte_legal");

/** Sin clave foránea a `perfil`: los módulos no comparten tablas. */
export const acceptances = soporteLegal.table(
  "acceptances",
  {
    profileId: uuid("profile_id").notNull(),
    document: text("document").notNull(),
    version: text("version").notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.profileId, t.document, t.version] })],
);
