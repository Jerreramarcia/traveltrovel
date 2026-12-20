import {
  accountsRoute,
  changePasswordRoute,
  googleRedeemRoute,
  googleReturnRoute,
  googleStartRoute,
  loginRoute,
  logoutRoute,
  newPasswordRoute,
  recoverRoute,
  refreshRoute,
  registerRoute,
  resendCodeRoute,
  unlinkGoogleRoute,
  verifyRoute,
  type Session,
} from "@app/contracts";
import type { OpenAPIHono } from "@hono/zod-openapi";
import { DomainError, type Result } from "@app/shared";
import {
  authenticatedUser,
  requireAuth,
  type AuthenticatedUser,
} from "../../../platform/auth-middleware.js";
import type { Environment } from "../../../platform/config.js";
import type { EventBus } from "../../../platform/events.js";
import type { RateLimiter } from "../../../platform/rate-limit.js";
import { toDomainError, type AuthError } from "../application/auth-error.js";
import type { AuthProvider, ProviderSession } from "../application/auth-provider.js";
import type { ProfileIdResolver } from "../application/profile-id-resolver.js";
import * as useCases from "../application/use-cases.js";
import { isAllowedReturnTo, signState, verifyState } from "./google-state.js";

export type IdentidadRoutesDeps = {
  auth: AuthProvider;
  events: EventBus;
  rateLimiter: RateLimiter;
  /** Base pública de la API, para la URL de vuelta de Google. */
  publicBaseUrl: string;
  profiles: ProfileIdResolver;
  /** Clave HMAC del `state` de Google (`AUTH_STATE_SECRET`). */
  stateSecret: string;
  environment: Environment;
  /** Reloj inyectable para los tests; por defecto, la hora real. */
  now?: () => number;
};

const TEN_MINUTES = 10 * 60;
const ONE_HOUR = 60 * 60;
/** Intentos por correo e IP: `entrar`, `verificar`, `nueva-clave` y `cambiar-clave`. */
const ATTEMPTS = { limit: 5, windowSeconds: TEN_MINUTES };
/** Envíos de correo: por correo y, aparte, por IP. */
const SENDS_PER_EMAIL = { limit: 3, windowSeconds: TEN_MINUTES };
const SENDS_PER_IP = { limit: 20, windowSeconds: ONE_HOUR };
/**
 * `entrar` por IP, además de por correo e IP: Neon Auth no limita por IP detrás del Worker
 * (medido en staging, ADR 0003), así que sin esto una IP podría probar contraseñas con muchos
 * correos distintos.
 */
const SIGN_INS_PER_IP = { limit: 5, windowSeconds: 60 };
/** `salir` no lleva Bearer: por IP, para que no sea un camino libre hacia Neon. */
const LOGOUTS_PER_IP = { limit: 10, windowSeconds: TEN_MINUTES };

/**
 * Todas las políticas en uso. Cada una debe escalar (`scaledLimit`) a un binding de Workers que
 * exista (`RATE_LIMIT_BINDINGS` en `main.ts`): si no, el adaptador lanza en cada petición.
 */
export const IDENTIDAD_RATE_POLICIES = {
  attempts: ATTEMPTS,
  sendsPerEmail: SENDS_PER_EMAIL,
  sendsPerIp: SENDS_PER_IP,
  signInsPerIp: SIGN_INS_PER_IP,
  logoutsPerIp: LOGOUTS_PER_IP,
} as const;

/** Lanza el error del puerto como `DomainError` (lo traduce `onError`) o devuelve el valor. */
function unwrap<T>(result: Result<T, AuthError>): T {
  if (!result.ok) throw toDomainError(result.error);
  return result.value;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

const clientIp = (c: { req: { header(name: string): string | undefined } }) =>
  c.req.header("cf-connecting-ip") ?? "unknown";

const esc = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

/** Página de rebote hacia la app: sin scripts, solo meta refresh y un enlace. */
function bounceHtml(target: string): string {
  const url = esc(target);
  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="refresh" content="0;url=${url}"><title>TravelTrovel</title></head><body><p>Volviendo a TravelTrovel…</p><p><a href="${url}">Abrir TravelTrovel</a></p></body></html>`;
}

export function registerIdentidadRoutes(app: OpenAPIHono, deps: IdentidadRoutesDeps): void {
  const useCaseDeps = { auth: deps.auth, events: deps.events };
  const nowMs = deps.now ?? (() => Date.now());

  // La app solo ve su `profileId`; el id del proveedor no sale de aquí.
  async function toSession(session: ProviderSession): Promise<Session> {
    const token = await deps.auth.verifyAccessToken(session.accessToken);
    const name = token.ok ? (token.value.name ?? "") : "";
    const id = await deps.profiles(session.authId, { name });
    return {
      accessToken: session.accessToken,
      accessTokenExpiresAt: session.accessTokenExpiresAt.toISOString(),
      refreshToken: session.refreshToken,
      user: { id, emailVerified: session.emailVerified },
      isNewUser: session.isNewUser,
    };
  }

  async function allow(key: string, policy: { limit: number; windowSeconds: number }) {
    const { allowed } = await deps.rateLimiter.hit(key, policy.limit, policy.windowSeconds);
    if (!allowed) throw new DomainError("RATE_LIMITED", "Demasiadas peticiones", 429);
  }

  // Las claves llevan el correo con hash: ni el límite ni sus métricas ven el correo en claro.
  async function limitAttempts(route: string, who: string, ip: string) {
    await allow(`${route}:${await sha256Hex(who)}:${ip}`, ATTEMPTS);
  }
  async function limitSends(route: string, email: string, ip: string) {
    await allow(`${route}:email:${await sha256Hex(email)}`, SENDS_PER_EMAIL);
    await allow(`${route}:ip:${ip}`, SENDS_PER_IP);
  }

  // Verificador para `requireAuth`: cualquier fallo del proveedor es «no autenticado».
  const verify = async (token: string): Promise<AuthenticatedUser | null> => {
    const result = await deps.auth.verifyAccessToken(token);
    return result.ok
      ? {
          authId: result.value.authId,
          email: result.value.email,
          emailVerified: result.value.emailVerified,
        }
      : null;
  };
  const auth = requireAuth(verify);
  app.use("/v1/identidad/cambiar-clave", auth);
  app.use("/v1/identidad/cuentas", auth);
  app.use("/v1/identidad/cuentas/google", auth);

  app.openapi(registerRoute, async (c) => {
    const body = c.req.valid("json");
    await limitSends("registro", body.email, clientIp(c));
    // Misma respuesta si el correo ya existía (`registerAccount` no lo distingue).
    unwrap(await useCases.registerAccount(useCaseDeps, body));
    return c.body(null, 202);
  });

  app.openapi(verifyRoute, async (c) => {
    const { email, code } = c.req.valid("json");
    await limitAttempts("verificar", email, clientIp(c));
    const session = unwrap(await useCases.verifyEmail(useCaseDeps, email, code));
    return c.json(await toSession(session), 200);
  });

  app.openapi(resendCodeRoute, async (c) => {
    const { email } = c.req.valid("json");
    await limitSends("reenviar-codigo", email, clientIp(c));
    unwrap(await useCases.sendVerificationCode(useCaseDeps, email));
    return c.body(null, 202);
  });

  app.openapi(loginRoute, async (c) => {
    const { email, password } = c.req.valid("json");
    await allow(`entrar:ip:${clientIp(c)}`, SIGN_INS_PER_IP);
    await limitAttempts("entrar", email, clientIp(c));
    const session = unwrap(await useCases.signIn(useCaseDeps, email, password));
    return c.json(await toSession(session), 200);
  });

  app.openapi(refreshRoute, async (c) => {
    const { refreshToken } = c.req.valid("json");
    const session = unwrap(await useCases.refreshSession(useCaseDeps, refreshToken));
    return c.json(await toSession(session), 200);
  });

  app.openapi(logoutRoute, async (c) => {
    await allow(`salir:ip:${clientIp(c)}`, LOGOUTS_PER_IP);
    // Cerrar con un token inválido es inofensivo: el proveedor lo da por cerrado y se responde 204
    // igual. Solo una caída del proveedor es 503.
    unwrap(await useCases.signOut(useCaseDeps, c.req.valid("header")["x-refresh-token"]));
    return c.body(null, 204);
  });

  app.openapi(recoverRoute, async (c) => {
    const { email } = c.req.valid("json");
    await limitSends("recuperar", email, clientIp(c));
    unwrap(await useCases.requestPasswordReset(useCaseDeps, email));
    return c.body(null, 202);
  });

  app.openapi(newPasswordRoute, async (c) => {
    const { email, code, password } = c.req.valid("json");
    await limitAttempts("nueva-clave", email, clientIp(c));
    unwrap(await useCases.resetPassword(useCaseDeps, email, code, password));
    return c.body(null, 204);
  });

  app.openapi(changePasswordRoute, async (c) => {
    const user = authenticatedUser(c);
    const { currentPassword, newPassword } = c.req.valid("json");
    // El límite cuenta contra la cuenta destino: el `authId` verificado del Bearer, que el caso de
    // uso comprueba que es el dueño de la sesión.
    await limitAttempts("cambiar-clave", user.authId, clientIp(c));
    const session = unwrap(
      await useCases.changePassword(
        useCaseDeps,
        c.req.valid("header")["x-refresh-token"],
        user.authId,
        currentPassword,
        newPassword,
      ),
    );
    return c.json(await toSession(session), 200);
  });

  app.openapi(accountsRoute, async (c) => {
    const methods = unwrap(
      await useCases.listLoginMethods(useCaseDeps, authenticatedUser(c).authId),
    );
    return c.json({ methods }, 200);
  });

  app.openapi(unlinkGoogleRoute, async (c) => {
    unwrap(await useCases.unlinkGoogle(useCaseDeps, authenticatedUser(c).authId));
    return c.body(null, 204);
  });

  app.openapi(googleStartRoute, async (c) => {
    const { returnTo } = c.req.valid("query");
    if (!isAllowedReturnTo(returnTo, deps.environment)) {
      throw new DomainError("INVALID_REQUEST", "returnTo no permitido", 400);
    }
    const state = await signState(deps.stateSecret, returnTo, nowMs());
    const callbackUrl = `${deps.publicBaseUrl}/v1/identidad/google/vuelta?state=${state}`;
    const started = unwrap(await useCases.startGoogle(useCaseDeps, callbackUrl));
    return c.json({ url: started.redirectUrl, challenge: started.challenge }, 200);
  });

  app.openapi(googleReturnRoute, async (c) => {
    const returnTo = await verifyState(deps.stateSecret, c.req.query("state") ?? "", nowMs());
    // Aunque la firma sea nuestra, se vuelve a comprobar el destino (defensa en profundidad).
    if (!returnTo || !isAllowedReturnTo(returnTo, deps.environment)) {
      throw new DomainError("INVALID_REQUEST", "Vuelta no válida", 400);
    }
    const verifier = c.req.query("neon_auth_session_verifier");
    const target = verifier
      ? `${returnTo}${returnTo.includes("?") ? "&" : "?"}neon_auth_session_verifier=${encodeURIComponent(verifier)}`
      : returnTo;
    return c.body(bounceHtml(target), 200, {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": "default-src 'none'",
      "Cache-Control": "no-store",
    });
  });

  app.openapi(googleRedeemRoute, async (c) => {
    const { verifier, challenge } = c.req.valid("json");
    const session = unwrap(await useCases.exchangeGoogle(useCaseDeps, verifier, challenge));
    return c.json(await toSession(session), 200);
  });
}
