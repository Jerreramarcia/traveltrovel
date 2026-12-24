import { DomainError } from "@app/shared";
import type { Context, MiddlewareHandler } from "hono";

/** Persona autenticada. `perfil` añade su `profileId` aparte: `platform` no conoce los módulos. */
export type AuthenticatedUser = { authId: string; email: string; emailVerified: boolean };

export type AuthVariables = { user: AuthenticatedUser };

const BEARER = /^Bearer\s+(\S+)$/i;

const unauthenticated = () => new DomainError("UNAUTHENTICATED", "No autenticado", 401);

/** Lo que hace falta del proveedor de identidad: `platform` no importa `identidad`. */
type AccessTokenVerifier = {
  verifyAccessToken(token: string): Promise<{ ok: true; value: AuthenticatedUser } | { ok: false }>;
};

/** Verificador para `requireAuth`: cualquier fallo del proveedor es «no autenticado». */
export function verify(
  auth: AccessTokenVerifier,
): (token: string) => Promise<AuthenticatedUser | null> {
  return async (token) => {
    const result = await auth.verifyAccessToken(token);
    return result.ok
      ? {
          authId: result.value.authId,
          email: result.value.email,
          emailVerified: result.value.emailVerified,
        }
      : null;
  };
}

/**
 * Exige `Authorization: Bearer <token>` y deja `c.var.user`. Sin cabecera, con un token que el
 * verificador rechaza o si el verificador falla (p. ej. JWKS caído), responde 401
 * `UNAUTHENTICATED` sin detalle: nunca 500 y sin filtrar el motivo.
 */
export function requireAuth(
  verify: (token: string) => Promise<AuthenticatedUser | null>,
): MiddlewareHandler<{ Variables: AuthVariables }> {
  return async (c, next) => {
    const token = BEARER.exec(c.req.header("authorization") ?? "")?.[1];
    if (!token) throw unauthenticated();
    let user: AuthenticatedUser | null;
    try {
      user = await verify(token);
    } catch {
      user = null;
    }
    if (!user) throw unauthenticated();
    c.set("user", user);
    await next();
  };
}

/** Usuario que dejó `requireAuth`; los handlers de rutas protegidas lo leen con esto. */
export function authenticatedUser(c: Context): AuthenticatedUser {
  return (c as unknown as Context<{ Variables: AuthVariables }>).get("user");
}

/**
 * La persona de la petición si trae una sesión válida; si no (sin cabecera, token rechazado o
 * verificador caído), `null`: es para las rutas públicas, que se leen igual sin cuenta.
 */
export async function optionalUser(
  verify: (token: string) => Promise<AuthenticatedUser | null>,
  c: Context,
): Promise<AuthenticatedUser | null> {
  const token = BEARER.exec(c.req.header("authorization") ?? "")?.[1];
  if (!token) return null;
  try {
    return await verify(token);
  } catch {
    return null;
  }
}
