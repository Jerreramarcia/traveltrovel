import { sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";

/**
 * Busca cuentas por correo en la tabla de usuarios de Neon Auth (`neon_auth."user"`, que vive en
 * la misma base). Solo la usan los scripts de operación (p. ej. dar la cuenta revisora): la API no
 * busca nunca a nadie por correo.
 */
export class NeonUserDirectory {
  constructor(private readonly db: PostgresJsDatabase) {}

  /**
   * El id de la cuenta en Neon Auth (el `authId` del perfil) y si su correo está verificado, o
   * `null`. Sin distinguir mayúsculas.
   */
  async findByEmail(email: string): Promise<{ authId: string; emailVerified: boolean } | null> {
    const rows = await this.db.execute<{ id: string; verified: boolean | null }>(
      sql`SELECT id, "emailVerified" AS verified FROM neon_auth."user" WHERE lower(email) = ${email.trim().toLowerCase()} LIMIT 1`,
    );
    const row = rows[0];
    return row ? { authId: row.id, emailVerified: row.verified === true } : null;
  }
}
