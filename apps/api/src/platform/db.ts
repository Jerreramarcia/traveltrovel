import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";

/** En Workers se crea un cliente por petición: no se reutiliza entre peticiones. */
export function createDb(databaseUrl: string): {
  db: PostgresJsDatabase;
  close(): Promise<void>;
} {
  const client = postgres(databaseUrl, { max: 1, prepare: false });
  return { db: drizzle(client), close: () => client.end() };
}

export type Db = ReturnType<typeof createDb>;
