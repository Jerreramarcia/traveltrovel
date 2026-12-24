import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "../../../../platform/db.js";
import { NeonUserDirectory } from "./neon-user-directory.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL es obligatoria para test:int");

const AUTH_ID = "test-neon-user-directory-1";
const OTHER_ID = "test-neon-user-directory-2";

// La base desechable no trae el esquema de Neon Auth: se crea con las dos columnas que se leen.
describe("NeonUserDirectory (postgres)", () => {
  const conn = createDb(databaseUrl);
  const { db } = conn;
  beforeAll(async () => {
    await db.execute(sql`CREATE SCHEMA IF NOT EXISTS neon_auth`);
    await db.execute(
      sql`CREATE TABLE IF NOT EXISTS neon_auth."user" (id text PRIMARY KEY, email text NOT NULL, "emailVerified" boolean NOT NULL DEFAULT false)`,
    );
    await db.execute(
      sql`INSERT INTO neon_auth."user" (id, email, "emailVerified") VALUES (${AUTH_ID}, 'Directorio@Example.test', true), (${OTHER_ID}, 'sinverificar@example.test', false) ON CONFLICT DO NOTHING`,
    );
  });
  afterAll(async () => {
    try {
      await db.execute(sql`DELETE FROM neon_auth."user" WHERE id IN (${AUTH_ID}, ${OTHER_ID})`);
    } finally {
      await conn.close();
    }
  });

  it("encuentra la cuenta por correo sin distinguir mayúsculas ni espacios", async () => {
    const directory = new NeonUserDirectory(db);
    expect(await directory.findByEmail("  directorio@example.TEST ")).toEqual({
      authId: AUTH_ID,
      emailVerified: true,
    });
  });

  it("dice si el correo no está verificado", async () => {
    expect(await new NeonUserDirectory(db).findByEmail("sinverificar@example.test")).toEqual({
      authId: OTHER_ID,
      emailVerified: false,
    });
  });

  it("da null si no hay cuenta con ese correo", async () => {
    expect(await new NeonUserDirectory(db).findByEmail("nadie@example.test")).toBeNull();
  });
});
