import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { createDb } from "../../../platform/db.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL es obligatoria para test:int");

const MARKER = "-- backfill: organizador de cada viaje existente";
const drizzleDir = join(import.meta.dirname, "../../../../drizzle");

/** El SQL que sigue al comentario del backfill en la migración de `grupo`. */
function backfillSql(): string {
  const file = readdirSync(drizzleDir).find((f) => f.startsWith("0004_") && f.endsWith(".sql"));
  if (!file) throw new Error("No existe la migración 0004");
  const text = readFileSync(join(drizzleDir, file), "utf8");
  const at = text.indexOf(MARKER);
  if (at < 0) throw new Error("La migración no tiene el comentario del backfill");
  return text.slice(at + MARKER.length);
}

describe("backfill de organizadores (migración 0004)", () => {
  const conn = createDb(databaseUrl);
  const { db } = conn;
  const tripId = "00000000-0000-7000-8000-00000000b001";
  const ownerId = "00000000-0000-7000-8000-00000000b002";

  afterAll(async () => {
    try {
      await db.execute(sql`delete from grupo.participants where trip_id = ${tripId}`);
      await db.execute(sql`delete from viajes.trips where id = ${tripId}`);
      await db.execute(sql`delete from perfil.profiles where id = ${ownerId}`);
    } finally {
      await conn.close();
    }
  });

  const participantsOfTrip = () =>
    db.execute<{ role: string; profile_id: string; display_name: string; joined_at: Date }>(
      sql`select role, profile_id, display_name, joined_at from grupo.participants where trip_id = ${tripId}`,
    );

  it("creates one organizer for a trip without participants and can be repeated", async () => {
    await db.execute(sql`insert into perfil.profiles (id, auth_id, name, username, preferences)
      values (${ownerId}, ${`auth-${ownerId}`}, 'Marta Pérez', ${`u${ownerId.slice(-6)}`}, '{}'::jsonb)`);
    // Un viaje anterior a la fase: sin participante.
    await db.execute(sql`insert into viajes.trips (id, owner_profile_id, name, destination_name,
      destination_lat, destination_lng, destination_source, time_zone, currency, start_date, end_date)
      values (${tripId}, ${ownerId}, 'Tokio', 'Tokio', 35.6, 139.6, 'search', 'Asia/Tokyo', 'EUR',
      '2026-10-14', '2026-10-17')`);
    expect(await participantsOfTrip()).toHaveLength(0);

    const backfill = backfillSql();
    await db.execute(sql.raw(backfill));
    const rows = await participantsOfTrip();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      role: "organizer",
      profile_id: ownerId,
      display_name: "Marta Pérez",
    });

    await db.execute(sql.raw(backfill));
    expect(await participantsOfTrip()).toHaveLength(1);
  });
});
