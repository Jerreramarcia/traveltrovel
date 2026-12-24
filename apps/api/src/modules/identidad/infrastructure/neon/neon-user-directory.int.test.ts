import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "../../../../platform/db.js";
import { NeonUserDirectory } from "./neon-user-directory.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL es obligatoria para test:int");

const AUTH_ID = "test-neon-user-directory-1";

// La base desechable no trae el esquema de Neon Auth: se crea con las dos columnas que se leen.
describe("NeonUserDirectory (postgres)", () => {
  const conn = createDb(databaseUrl);
  const { db } = conn;
  beforeAll(async () => {
    await db.execute(sql`CREATE SCHEMA IF NOT EXISTS neon_auth`);
    await db.execute(
      sql`CREATE TABLE IF NOT EXISTS neon_auth."user" (id text PRIMARY KEY, email text NOT NULL)`,
    );
    await db.execute(
      sql`INSERT INTO neon_auth."user" (id, email) VALUES (${AUTH_ID}, 'Directorio@Example.test') ON CONFLICT DO NOTHING`,
    );
  });
  afterAll(async () => {
    try {
      await db.execute(sql`DELETE FROM neon_auth."user" WHERE id = ${AUTH_ID}`);
    } finally {
      await conn.close();
    }
  });

  it("encuentra la cuenta por correo sin distinguir mayúsculas ni espacios", async () => {
    const directory = new NeonUserDirectory(db);
    expect(await directory.findAuthIdByEmail("  directorio@example.TEST ")).toBe(AUTH_ID);
  });

  it("da null si no hay cuenta con ese correo", async () => {
    expect(await new NeonUserDirectory(db).findAuthIdByEmail("nadie@example.test")).toBeNull();
  });
});
