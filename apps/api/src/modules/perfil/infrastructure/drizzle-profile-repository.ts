import { err, ok, type Result } from "@app/shared";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type {
  NewProfile,
  ProfileChanges,
  ProfileRepository,
  UpdateFailure,
} from "../application/profile-repository.js";
import { anonymizedFields, type Profile } from "../domain/profile.js";
import { profiles } from "./schema.js";

type Row = typeof profiles.$inferSelect;

/** El motivo de un `DrizzleQueryError` va en `cause`: se recorre buscando el código de Postgres. */
function isUniqueViolation(error: unknown): boolean {
  for (let e: unknown = error, depth = 0; e && depth < 5; depth++) {
    if (typeof e === "object" && "code" in e && e.code === "23505") {
      return true;
    }
    e = typeof e === "object" ? (e as { cause?: unknown }).cause : undefined;
  }
  return false;
}

const toProfile = (row: Row): Profile => ({
  ...row,
  // Las columnas son `text`: los valores válidos los garantiza la capa de aplicación.
  language: row.language as Profile["language"],
  currency: row.currency as Profile["currency"],
});

export class DrizzleProfileRepository implements ProfileRepository {
  constructor(private readonly db: PostgresJsDatabase) {}

  async findById(id: string): Promise<Profile | null> {
    const rows = await this.db.select().from(profiles).where(eq(profiles.id, id)).limit(1);
    return rows[0] ? toProfile(rows[0]) : null;
  }

  async findByAuthId(authId: string): Promise<Profile | null> {
    const rows = await this.db.select().from(profiles).where(eq(profiles.authId, authId)).limit(1);
    return rows[0] ? toProfile(rows[0]) : null;
  }

  async findByUsername(username: string): Promise<Profile | null> {
    const rows = await this.db
      .select()
      .from(profiles)
      .where(sql`lower(${profiles.username}) = ${username.toLowerCase()}`)
      .limit(1);
    return rows[0] ? toProfile(rows[0]) : null;
  }

  async insertIfAbsent(input: NewProfile): Promise<Profile | null> {
    // Sin objetivo de conflicto: cubre `auth_id` y el índice único de `lower(username)`.
    const rows = await this.db
      .insert(profiles)
      .values({
        ...input,
        username: input.username.toLowerCase(),
        updatedAt: input.createdAt,
      })
      .onConflictDoNothing()
      .returning();
    return rows[0] ? toProfile(rows[0]) : null;
  }

  async update(
    id: string,
    changes: ProfileChanges,
    now: Date,
  ): Promise<Result<Profile, UpdateFailure>> {
    const { username, ...rest } = changes;
    // Drizzle ignora los campos `undefined` del `set`.
    const set = {
      ...rest,
      ...(username === undefined ? {} : { username: username.toLowerCase() }),
      updatedAt: now,
    };
    try {
      const rows = await this.db.update(profiles).set(set).where(eq(profiles.id, id)).returning();
      return rows[0] ? ok(toProfile(rows[0])) : err("not_found");
    } catch (error) {
      if (isUniqueViolation(error)) return err("username_taken");
      throw error;
    }
  }

  async anonymize(id: string, now: Date): Promise<Result<Profile, "not_found">> {
    // Una sola sentencia UPDATE: atómica, y `deleted_at IS NULL` impide pisar un borrado previo.
    const rows = await this.db
      .update(profiles)
      .set({ ...anonymizedFields(id), deletedAt: now, updatedAt: now })
      .where(and(eq(profiles.id, id), isNull(profiles.deletedAt)))
      .returning();
    return rows[0] ? ok(toProfile(rows[0])) : err("not_found");
  }
}
