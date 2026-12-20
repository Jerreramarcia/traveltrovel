import { DomainError } from "@app/shared";
import type { Context, MiddlewareHandler } from "hono";
import { authenticatedUser, type AuthVariables } from "../../../platform/auth-middleware.js";
import { ensureProfile, type EnsureProfileDeps } from "../application/ensure-profile.js";
import type { Profile } from "../domain/profile.js";

export type ProfileVariables = AuthVariables & { profile: Profile };

/**
 * Va detrás de `requireAuth`: deja `c.var.profile`, creando el perfil si es la primera petición
 * de la persona (así nunca queda una identidad sin perfil). Con la cuenta borrada responde 401
 * `UNAUTHENTICATED`, igual que `requireAuth`, porque su JWT sigue siendo válido hasta 15 minutos
 * (ADR 0003); no crea otro perfil.
 */
export function requireProfile(
  deps: EnsureProfileDeps,
): MiddlewareHandler<{ Variables: ProfileVariables }> {
  return async (c, next) => {
    const user = authenticatedUser(c);
    // Pista neutra: el nombre y el usuario son públicos y nunca deben salir del correo. El nombre
    // real ya lo dejó el alta de la cuenta; esto solo cubre el perfil que falta.
    const profile = await ensureProfile(deps, user.authId, { name: "" });
    if (profile.deletedAt) throw new DomainError("UNAUTHENTICATED", "No autenticado", 401);
    c.set("profile", profile);
    await next();
  };
}

/** Perfil que dejó `requireProfile`; los handlers de rutas con perfil lo leen con esto. */
export function currentProfile(c: Context): Profile {
  return (c as unknown as Context<{ Variables: ProfileVariables }>).get("profile");
}
