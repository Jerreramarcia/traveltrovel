import { sql } from "drizzle-orm";
import { index, pgSchema, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

export const grupo = pgSchema("grupo");

/**
 * Sin claves foráneas a otros esquemas (`viajes`, `perfil`): cada módulo es dueño de sus tablas.
 * Quien sale conserva su fila con `left_at`.
 */
export const participants = grupo.table(
  "participants",
  {
    id: uuid("id").primaryKey(),
    tripId: uuid("trip_id").notNull(),
    // `null` para las personas sin cuenta.
    profileId: uuid("profile_id"),
    displayName: text("display_name").notNull(),
    contact: text("contact"),
    // organizer | traveler | spender | viewer | guest: lo valida la capa de aplicación.
    role: text("role").notNull(),
    // Nombre de la ficha sin cuenta que ocupó esta cuenta; permite deshacer la unión.
    claimedFromName: text("claimed_from_name"),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
    leftAt: timestamp("left_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("participants_trip_profile_uq")
      .on(t.tripId, t.profileId)
      .where(sql`${t.profileId} is not null`),
    uniqueIndex("participants_one_active_organizer_uq")
      .on(t.tripId)
      .where(sql`${t.role} = 'organizer' and ${t.leftAt} is null`),
    index("participants_profile_id_idx").on(t.profileId),
  ],
);

export const invitations = grupo.table(
  "invitations",
  {
    id: uuid("id").primaryKey(),
    tripId: uuid("trip_id").notNull(),
    // link | personal
    kind: text("kind").notNull(),
    // traveler | spender | viewer
    role: text("role").notNull(),
    inviteeName: text("invitee_name"),
    token: text("token").notNull(),
    createdBy: uuid("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    usedAt: timestamp("used_at", { withTimezone: true }),
    declinedAt: timestamp("declined_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("invitations_token_uq").on(t.token),
    uniqueIndex("invitations_one_link_per_trip_uq")
      .on(t.tripId)
      .where(sql`${t.kind} = 'link' and ${t.revokedAt} is null`),
    index("invitations_trip_id_idx").on(t.tripId),
    index("invitations_created_by_idx").on(t.createdBy),
  ],
);
