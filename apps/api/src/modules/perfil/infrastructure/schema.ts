import { sql } from "drizzle-orm";
import { jsonb, pgSchema, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import type { Preferences } from "../domain/profile.js";

export const perfil = pgSchema("perfil");

export const profiles = perfil.table(
  "profiles",
  {
    id: uuid("id").primaryKey(),
    authId: text("auth_id").notNull().unique(),
    name: text("name").notNull(),
    username: text("username").notNull(),
    city: text("city"),
    bio: text("bio"),
    language: text("language").notNull().default("es"),
    currency: text("currency").notNull().default("EUR"),
    preferences: jsonb("preferences").$type<Preferences>().notNull(),
    onboardingCompletedAt: timestamp("onboarding_completed_at", { withTimezone: true }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("profiles_username_lower_idx").on(sql`lower(${t.username})`)],
);
