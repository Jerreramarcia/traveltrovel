import { pgSchema, text, timestamp } from "drizzle-orm/pg-core";

export const sistema = pgSchema("sistema");

export const settings = sistema.table("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
