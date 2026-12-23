import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { createDb } from "../../../platform/db.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL es obligatoria para test:int");

const MARKER = "-- backfill: moneda de cada viaje existente";
const END = "--> statement-breakpoint";
const drizzleDir = join(import.meta.dirname, "../../../../drizzle");

/** El SQL entre el comentario del backfill y el final de su sentencia en la migración 0006. */
function backfillSql(): string {
  const file = readdirSync(drizzleDir).find((f) => f.startsWith("0006_") && f.endsWith(".sql"));
  if (!file) throw new Error("No existe la migración 0006");
  const text = readFileSync(join(drizzleDir, file), "utf8");
  const at = text.indexOf(MARKER);
  if (at < 0) throw new Error("La migración no tiene el comentario del backfill");
  return text.slice(at + MARKER.length).split(END)[0] ?? "";
}

describe("backfill de la moneda de los viajes (migración 0006)", () => {
  const conn = createDb(databaseUrl);
  const { db } = conn;
  const ownerJpy = "00000000-0000-7000-8000-00000000c001";
  const tripJpy = "00000000-0000-7000-8000-00000000c002";
  const tripOrphan = "00000000-0000-7000-8000-00000000c003";
  const orphanOwner = "00000000-0000-7000-8000-00000000c004";

  afterAll(async () => {
    try {
      await db.execute(sql`delete from viajes.trips where id in (${tripJpy}, ${tripOrphan})`);
      await db.execute(sql`delete from perfil.profiles where id = ${ownerJpy}`);
      await db.execute(sql`alter table viajes.trips alter column currency set not null`);
    } finally {
      await conn.close();
    }
  });

  const currencyOf = async (id: string) =>
    (
      await db.execute<{ currency: string | null }>(
        sql`select currency from viajes.trips where id = ${id}`,
      )
    )[0]?.currency;

  const insertTrip = (id: string, owner: string) =>
    db.execute(sql`insert into viajes.trips (id, owner_profile_id, name, destination_name,
      destination_lat, destination_lng, destination_source, time_zone, start_date, end_date)
      values (${id}, ${owner}, 'Tokio', 'Tokio', 35.6, 139.6, 'search', 'Asia/Tokyo',
      '2026-10-14', '2026-10-17')`);

  it("takes the owner's profile currency, falls back to EUR and can be repeated", async () => {
    await db.execute(sql`insert into perfil.profiles (id, auth_id, name, username, currency, preferences)
      values (${ownerJpy}, ${`auth-${ownerJpy}`}, 'Marta Pérez', ${`u${ownerJpy.slice(-6)}`}, 'JPY', '{}'::jsonb)`);
    // Un viaje anterior a la fase no tiene moneda: se simula quitando la restricción un momento.
    await db.execute(sql`alter table viajes.trips alter column currency drop not null`);
    await insertTrip(tripJpy, ownerJpy);
    await insertTrip(tripOrphan, orphanOwner);
    expect(await currencyOf(tripJpy)).toBeNull();

    const backfill = backfillSql();
    await db.execute(sql.raw(backfill));
    expect(await currencyOf(tripJpy)).toBe("JPY");
    expect(await currencyOf(tripOrphan)).toBe("EUR");

    await db.execute(sql.raw(backfill));
    expect(await currencyOf(tripJpy)).toBe("JPY");
    expect(await currencyOf(tripOrphan)).toBe("EUR");
  });
});
