// Solo para los tests de integración contra la rama `ci-auth` (ADR 0003). El Worker nunca lo carga.
import postgres from "postgres";

export type CiAuthEnv = { authUrl: string; jwksUrl: string; databaseUrl: string };

/** Contra `ci-auth` no hay dominios de confianza, pero `allow_localhost` está activo. */
export const CI_ORIGIN = "http://localhost";

/** Lee las variables del CI; `undefined` si falta alguna (el test se salta con aviso). */
export function readCiAuthEnv(env: Record<string, string | undefined>): CiAuthEnv | undefined {
  const authUrl = env.NEON_AUTH_URL_CI;
  const jwksUrl = env.NEON_AUTH_JWKS_URL_CI;
  const databaseUrl = env.DATABASE_URL_CI_AUTH;
  if (!authUrl || !jwksUrl || !databaseUrl) return undefined;
  return { authUrl, jwksUrl, databaseUrl };
}

/** `channel_binding=require` rompe postgres.js en Workers; se quita también aquí por coherencia. */
export function withoutChannelBinding(url: string): string {
  const parsed = new URL(url);
  parsed.searchParams.delete("channel_binding");
  return parsed.toString();
}

/**
 * `fetch` que reintenta los 429 tras `x-retry-after`: Neon limita las entradas y altas por IP
 * (unas 5 cada 10 s) y el contrato hace muchas seguidas desde la misma máquina.
 */
export const retryingFetch: typeof fetch = async (input, init) => {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(input, init);
    if (res.status !== 429 || attempt >= 3) return res;
    const seconds = Number(
      res.headers.get("x-retry-after") ?? res.headers.get("retry-after") ?? 10,
    );
    await new Promise((r) => setTimeout(r, (Number.isFinite(seconds) ? seconds : 10) * 1000 + 250));
  }
};

export const ciEmail = (): string => `ci+${crypto.randomUUID()}@example.test`;

/**
 * Ayudas de los tests contra `ci-auth`: crean la cuenta de servicio admin, marcan correos
 * como verificados y borran usuarios por SQL (los códigos OTP van cifrados: no hay `readCode`).
 */
export function createCiAuthHelpers(env: CiAuthEnv) {
  const sql = postgres(withoutChannelBinding(env.databaseUrl), { max: 1, prepare: false });

  return {
    /** Registra una cuenta aleatoria por la REST de Neon y la promueve a `admin` por SQL. */
    async createAdmin(): Promise<{ id: string; email: string; password: string }> {
      const email = `ci-admin+${crypto.randomUUID()}@example.test`;
      const password = `Ci-${crypto.randomUUID()}`;
      const res = await retryingFetch(`${env.authUrl}/sign-up/email`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: CI_ORIGIN },
        body: JSON.stringify({ name: "CI admin", email, password }),
      });
      if (!res.ok)
        throw new Error(`No se pudo crear la cuenta de servicio (HTTP ${String(res.status)})`);
      const body: { user?: { id?: string } } = await res.json();
      const id = body.user?.id;
      if (!id) throw new Error("La respuesta del alta no trae el id del usuario");
      await sql`UPDATE neon_auth."user" SET role = 'admin' WHERE id = ${id}`;
      return { id, email, password };
    },

    async markVerified(email: string): Promise<void> {
      await sql`UPDATE neon_auth."user" SET "emailVerified" = true WHERE email = ${email}`;
    },

    async findUserId(email: string): Promise<string | undefined> {
      const rows = await sql<
        { id: string }[]
      >`SELECT id FROM neon_auth."user" WHERE email = ${email}`;
      return rows[0]?.id;
    },

    async deleteByEmail(emails: string[]): Promise<void> {
      if (emails.length === 0) return;
      await sql`DELETE FROM neon_auth."user" WHERE email = ANY(${emails})`;
    },

    close: () => sql.end(),
  };
}
