import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";

/**
 * En Workers se crea un cliente por petición: no se reutiliza entre peticiones. Tiene una sola
 * conexión, así que mientras una transacción está abierta no puede ir nada por `db`: hay que
 * usar el repositorio de la transacción o leer antes de abrirla (si no, la petición se cuelga;
 * lo comprueba `app.int.test.ts`).
 */
export function createDb(databaseUrl: string): {
  db: PostgresJsDatabase;
  close(): Promise<void>;
} {
  const client = postgres(databaseUrl, { max: 1, prepare: false });
  return { db: drizzle(client), close: () => client.end() };
}

export type Db = ReturnType<typeof createDb>;
