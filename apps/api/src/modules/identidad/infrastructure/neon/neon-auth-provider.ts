import { err, ok, type Result } from "@app/shared";
import { createRemoteJWKSet, customFetch, decodeJwt, jwtVerify, type JWTPayload } from "jose";
import { authError, type AuthError, type AuthErrorCode } from "../../application/auth-error.js";
import type {
  AuthProvider,
  LoginMethod,
  ProviderSession,
  RegisterOutcome,
  VerifiedAccessToken,
} from "../../application/auth-provider.js";

export type NeonAuthProviderOptions = {
  /** Base de auth de la rama, p. ej. `https://ep-….neonauth…/neondb/auth`. */
  authUrl: string;
  jwksUrl: string;
  /** Cabecera `Origin` de cada petición: Neon rechaza las que no la traen. */
  origin: string;
  /** Cuenta de servicio con rol `admin`: borrar usuarios y operar sobre la cuenta de otro. */
  admin: { email: string; password: string };
  fetch?: typeof fetch;
  /** Tiempo máximo por llamada a Neon; por defecto, 8 s. */
  timeoutMs?: number;
};

type R<T> = Promise<Result<T, AuthError>>;
type NeonResponse = { status: number; body: unknown; cookies: Map<string, string> };

const SESSION_COOKIE = "__Secure-neon-auth.session_token";
// Neon fija el challenge con las dos grafías.
const CHALLENGE_COOKIES = [
  "__Secure-neon-auth.session_challenge",
  "__Secure-neon-auth.session_challange",
] as const;
const DEFAULT_TIMEOUT_MS = 8_000;
/** Neon no dice si el usuario de Google es nuevo: lo es si se creó a la vez que la sesión. */
const NEW_USER_WINDOW_MS = 60_000;
/** Octetos válidos en el valor de una cookie (RFC 6265): evita colar otras cookies o cabeceras. */
const COOKIE_VALUE = /^[\x21\x23-\x2B\x2D-\x3A\x3C-\x5B\x5D-\x7E]+$/;
const CHALLENGE =
  /^__Secure-neon-auth\.session_chall[ae]nge=[\x21\x23-\x2B\x2D-\x3A\x3C-\x5B\x5D-\x7E]+$/;

/** Códigos de error de Neon (Better Auth) con traducción fija, sea cual sea la operación. */
const KNOWN_CODES: Record<string, AuthErrorCode> = {
  INVALID_EMAIL_OR_PASSWORD: "INVALID_CREDENTIALS",
  INVALID_PASSWORD: "INVALID_CREDENTIALS",
  INVALID_OTP: "INVALID_CODE",
  OTP_EXPIRED: "EXPIRED_CODE",
  // Tras demasiados intentos Neon invalida el código: hace falta pedir otro.
  TOO_MANY_ATTEMPTS: "EXPIRED_CODE",
  PASSWORD_TOO_SHORT: "WEAK_PASSWORD",
  PASSWORD_TOO_LONG: "WEAK_PASSWORD",
  FAILED_TO_UNLINK_LAST_ACCOUNT: "LAST_LOGIN_METHOD",
  // Errores de configuración (Origin o callback fuera de los dominios de confianza).
  MISSING_OR_NULL_ORIGIN: "AUTH_PROVIDER_UNAVAILABLE",
  INVALID_ORIGIN: "AUTH_PROVIDER_UNAVAILABLE",
  INVALID_CALLBACKURL: "AUTH_PROVIDER_UNAVAILABLE",
};

const unavailable = () => err(authError("AUTH_PROVIDER_UNAVAILABLE"));

function errorCode(body: unknown): string | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const code = (body as { code?: unknown }).code;
  return typeof code === "string" ? code : undefined;
}

/**
 * Traduce una respuesta fallida de Neon a `AuthError`. Nunca copia el mensaje de Neon:
 * el mensaje es el propio código, así que no lleva correos ni tokens.
 */
function failure(res: NeonResponse, fallback: AuthErrorCode): AuthError {
  if (res.status >= 500) return authError("AUTH_PROVIDER_UNAVAILABLE");
  if (res.status === 429) return authError("RATE_LIMITED");
  const known = KNOWN_CODES[errorCode(res.body) ?? ""];
  return authError(known ?? fallback);
}

function parseSetCookies(headers: Headers): Map<string, string> {
  const cookies = new Map<string, string>();
  for (const line of headers.getSetCookie()) {
    const pair = line.split(";", 1)[0] ?? "";
    const eq = pair.indexOf("=");
    if (eq <= 0) continue;
    const value = pair.slice(eq + 1).trim();
    // Neon borra cookies con valor vacío antes de fijar la nueva (p. ej. al suplantar).
    if (value) cookies.set(pair.slice(0, eq).trim(), value);
  }
  return cookies;
}

const sessionCookie = (token: string) => `${SESSION_COOKIE}=${token}`;
const isNewUser = (body: unknown): boolean => {
  const b = body as { user?: { createdAt?: unknown }; session?: { createdAt?: unknown } } | null;
  const user = Date.parse(String(b?.user?.createdAt));
  const session = Date.parse(String(b?.session?.createdAt));
  return Number.isFinite(user) && Number.isFinite(session)
    ? Math.abs(session - user) < NEW_USER_WINDOW_MS
    : false;
};

/**
 * Adaptador de Neon Auth (Managed Better Auth) por su API REST (ADR 0003). Es el único
 * lugar que conoce URLs, cookies y rutas de Neon. El `refreshToken` es la cookie de sesión
 * de Neon; el de acceso, el JWT de `GET /token` (EdDSA, 900 s), verificado con el JWKS.
 */
export class NeonAuthProvider implements AuthProvider {
  private readonly authUrl: string;
  private readonly issuer: string;
  private readonly fetchFn: typeof fetch;
  private readonly timeoutMs: number;
  private readonly jwks: ReturnType<typeof createRemoteJWKSet>;

  constructor(private readonly options: NeonAuthProviderOptions) {
    this.authUrl = options.authUrl.replace(/\/+$/, "");
    // `iss` y `aud` del JWT son el host de neonauth de la rama.
    this.issuer = new URL(this.authUrl).origin;
    const injected = options.fetch;
    // Envuelto: en Workers, llamar a `fetch` suelto fuera de `globalThis` falla.
    this.fetchFn = injected ?? ((input, init) => fetch(input, init));
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.jwks = createRemoteJWKSet(new URL(options.jwksUrl), {
      timeoutDuration: this.timeoutMs,
      ...(injected
        ? { [customFetch]: (url: string, init: RequestInit) => injected(url, init) }
        : {}),
    });
  }

  // --- llamadas a Neon ---

  /** Red caída, timeout o 5xx: `AUTH_PROVIDER_UNAVAILABLE`. Los 4xx vuelven como respuesta. */
  private async request(
    method: "GET" | "POST",
    path: string,
    { body, cookie }: { body?: unknown; cookie?: string } = {},
  ): R<NeonResponse> {
    const headers: Record<string, string> = { Origin: this.options.origin };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (cookie) headers.Cookie = cookie;
    try {
      const res = await this.fetchFn(`${this.authUrl}${path}`, {
        method,
        headers,
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (res.status >= 500) return unavailable();
      const text = await res.text();
      let parsed: unknown;
      try {
        parsed = text ? JSON.parse(text) : undefined;
      } catch {
        parsed = undefined;
      }
      return ok({ status: res.status, body: parsed, cookies: parseSetCookies(res.headers) });
    } catch {
      // Sin detalles: el error de red podría arrastrar la URL o la cabecera.
      return unavailable();
    }
  }

  /** Pide el JWT con la cookie de sesión y arma la `ProviderSession`. */
  private async session(token: string, newUser = false): R<ProviderSession> {
    if (!COOKIE_VALUE.test(token)) return err(authError("UNAUTHENTICATED"));
    const res = await this.request("GET", "/token", { cookie: sessionCookie(token) });
    if (!res.ok) return res;
    if (res.value.status !== 200) return err(failure(res.value, "UNAUTHENTICATED"));
    const jwt = (res.value.body as { token?: unknown } | undefined)?.token;
    if (typeof jwt !== "string") return unavailable();
    let claims: JWTPayload;
    try {
      claims = decodeJwt(jwt);
    } catch {
      return unavailable();
    }
    if (typeof claims.sub !== "string" || typeof claims.exp !== "number") return unavailable();
    return ok({
      authId: claims.sub,
      accessToken: jwt,
      accessTokenExpiresAt: new Date(claims.exp * 1000),
      // Si Neon renueva la cookie al pedir el token, vale la nueva.
      refreshToken: res.value.cookies.get(SESSION_COOKIE) ?? token,
      emailVerified: claims.emailVerified === true,
      isNewUser: newUser,
    });
  }

  /** Para las respuestas que abren sesión (Set-Cookie con el token de sesión). */
  private sessionFrom(res: NeonResponse, newUser = false): R<ProviderSession> {
    const token = res.cookies.get(SESSION_COOKIE);
    return token ? this.session(token, newUser) : Promise.resolve(unavailable());
  }

  /** Operaciones que no revelan si el correo existe: `USER_NOT_FOUND` también es `ok`. */
  private async silent(path: string, body: unknown): R<void> {
    const res = await this.request("POST", path, { body });
    if (!res.ok) return res;
    if (res.value.status === 200 || errorCode(res.value.body) === "USER_NOT_FOUND") {
      return ok(undefined);
    }
    return err(failure(res.value, "AUTH_PROVIDER_UNAVAILABLE"));
  }

  /** Cierra una sesión sin importar el resultado (limpieza). */
  private async dropSession(token: string): Promise<void> {
    await this.request("POST", "/sign-out", { body: {}, cookie: sessionCookie(token) });
  }

  /**
   * Sesión de la cuenta de servicio, compartida por las operaciones de esta instancia (una por
   * isolate): cada entrada cuenta en el límite por IP de Neon, así que no se entra ni se sale
   * en cada operación. Se guarda la promesa para que dos peticiones a la vez entren una sola vez.
   */
  private adminSession: Promise<Result<string, AuthError>> | undefined;

  /** Cualquier fallo al entrar es de configuración: nunca `INVALID_CREDENTIALS` hacia fuera. */
  private async signInAdmin(): Promise<Result<string, AuthError>> {
    const res = await this.request("POST", "/sign-in/email", {
      body: { email: this.options.admin.email, password: this.options.admin.password },
    });
    if (!res.ok) return res;
    const token = res.value.status === 200 ? res.value.cookies.get(SESSION_COOKIE) : undefined;
    if (token) return ok(token);
    return err(authError(res.value.status === 429 ? "RATE_LIMITED" : "AUTH_PROVIDER_UNAVAILABLE"));
  }

  private adminToken(): Promise<Result<string, AuthError>> {
    const pending = (this.adminSession ??= this.signInAdmin().then((r) => {
      // Un fallo no se guarda: la siguiente operación vuelve a intentarlo.
      if (!r.ok && this.adminSession === pending) this.adminSession = undefined;
      return r;
    }));
    return pending;
  }

  /**
   * Llamada a una ruta `/admin/*` con la sesión guardada. Si Neon responde 401 (sesión
   * caducada o revocada), entra otra vez y repite la llamada una sola vez.
   */
  private async adminRequest(path: string, body: unknown): R<NeonResponse> {
    for (let attempt = 0; ; attempt++) {
      const session = this.adminToken();
      const token = await session;
      if (!token.ok) return token;
      const res = await this.request("POST", path, { body, cookie: sessionCookie(token.value) });
      if (!res.ok || res.value.status !== 401 || attempt > 0) return res;
      // Solo se descarta si nadie la ha renovado ya entretanto.
      if (this.adminSession === session) this.adminSession = undefined;
    }
  }

  /**
   * Las rutas de cuentas enlazadas exigen la sesión del propio usuario y el puerto solo da
   * el `authId`: la cuenta de servicio suplanta al usuario (`/admin/impersonate-user`) y
   * esa sesión se cierra siempre al acabar.
   */
  private async asUser<T>(authId: string, fn: (userCookie: string) => R<T>): R<T> {
    const res = await this.adminRequest("/admin/impersonate-user", { userId: authId });
    if (!res.ok) return res;
    const token = res.value.status === 200 ? res.value.cookies.get(SESSION_COOKIE) : undefined;
    if (!token) {
      const missing = errorCode(res.value.body) === "USER_NOT_FOUND";
      return err(
        missing ? authError("UNAUTHENTICATED") : failure(res.value, "AUTH_PROVIDER_UNAVAILABLE"),
      );
    }
    try {
      return await fn(sessionCookie(token));
    } finally {
      await this.dropSession(token);
    }
  }

  private async accounts(userCookie: string): R<{ providerId: string; accountId: string }[]> {
    const res = await this.request("GET", "/list-accounts", { cookie: userCookie });
    if (!res.ok) return res;
    if (res.value.status !== 200 || !Array.isArray(res.value.body)) {
      return err(failure(res.value, "AUTH_PROVIDER_UNAVAILABLE"));
    }
    return ok(
      (res.value.body as { providerId?: unknown; accountId?: unknown }[]).flatMap((a) =>
        typeof a.providerId === "string" && typeof a.accountId === "string"
          ? [{ providerId: a.providerId, accountId: a.accountId }]
          : [],
      ),
    );
  }

  // --- puerto ---

  async register(input: { name: string; email: string; password: string }): R<RegisterOutcome> {
    const res = await this.request("POST", "/sign-up/email", { body: input });
    if (!res.ok) return res;
    if (res.value.status === 200) {
      const id = (res.value.body as { user?: { id?: unknown } } | undefined)?.user?.id;
      if (typeof id !== "string") return unavailable();
      // El alta abre una sesión que no se usa: se cierra para no dejarla viva 7 días.
      const token = res.value.cookies.get(SESSION_COOKIE);
      if (token) await this.dropSession(token);
      return ok({ status: "created", authId: id });
    }
    if (errorCode(res.value.body)?.startsWith("USER_ALREADY_EXISTS"))
      return ok({ status: "exists" });
    return err(failure(res.value, "AUTH_PROVIDER_UNAVAILABLE"));
  }

  sendVerificationCode(email: string): R<void> {
    return this.silent("/email-otp/send-verification-otp", { email, type: "email-verification" });
  }

  async verifyEmail(email: string, code: string): R<ProviderSession> {
    const res = await this.request("POST", "/email-otp/verify-email", {
      body: { email, otp: code },
    });
    if (!res.ok) return res;
    if (res.value.status !== 200) return err(failure(res.value, "INVALID_CODE"));
    return this.sessionFrom(res.value);
  }

  async signIn(email: string, password: string): R<ProviderSession> {
    const res = await this.request("POST", "/sign-in/email", { body: { email, password } });
    if (!res.ok) return res;
    if (res.value.status !== 200) return err(failure(res.value, "INVALID_CREDENTIALS"));
    return this.sessionFrom(res.value);
  }

  refresh(refreshToken: string): R<ProviderSession> {
    return this.session(refreshToken);
  }

  async signOut(refreshToken: string): R<void> {
    if (!COOKIE_VALUE.test(refreshToken)) return ok(undefined);
    const res = await this.request("POST", "/sign-out", {
      body: {},
      cookie: sessionCookie(refreshToken),
    });
    // Una sesión que ya no vale cuenta como cerrada.
    return res.ok ? ok(undefined) : res;
  }

  requestPasswordReset(email: string): R<void> {
    return this.silent("/forget-password/email-otp", { email });
  }

  async resetPassword(email: string, code: string, newPassword: string): R<void> {
    const res = await this.request("POST", "/email-otp/reset-password", {
      body: { email, otp: code, password: newPassword },
    });
    if (!res.ok) return res;
    return res.value.status === 200 ? ok(undefined) : err(failure(res.value, "INVALID_CODE"));
  }

  async changePassword(refreshToken: string, current: string, next: string): R<ProviderSession> {
    if (!COOKIE_VALUE.test(refreshToken)) return err(authError("UNAUTHENTICATED"));
    const res = await this.request("POST", "/change-password", {
      body: { currentPassword: current, newPassword: next, revokeOtherSessions: true },
      cookie: sessionCookie(refreshToken),
    });
    if (!res.ok) return res;
    if (res.value.status !== 200) return err(failure(res.value, "UNAUTHENTICATED"));
    return this.sessionFrom(res.value);
  }

  listLoginMethods(authId: string): R<LoginMethod[]> {
    return this.asUser(authId, async (userCookie) => {
      const accounts = await this.accounts(userCookie);
      if (!accounts.ok) return accounts;
      const providers = new Set(accounts.value.map((a) => a.providerId));
      const methods: LoginMethod[] = [];
      if (providers.has("credential")) methods.push("password");
      if (providers.has("google")) methods.push("google");
      return ok(methods);
    });
  }

  unlinkGoogle(authId: string): R<void> {
    return this.asUser(authId, async (userCookie) => {
      const accounts = await this.accounts(userCookie);
      if (!accounts.ok) return accounts;
      const google = accounts.value.find((a) => a.providerId === "google");
      if (!google || accounts.value.length < 2) return err(authError("LAST_LOGIN_METHOD"));
      const res = await this.request("POST", "/unlink-account", {
        body: { providerId: "google", accountId: google.accountId },
        cookie: userCookie,
      });
      if (!res.ok) return res;
      return res.value.status === 200
        ? ok(undefined)
        : err(failure(res.value, "AUTH_PROVIDER_UNAVAILABLE"));
    });
  }

  async startGoogle(callbackUrl: string): R<{ redirectUrl: string; challenge: string }> {
    const res = await this.request("POST", "/sign-in/social", {
      body: { provider: "google", callbackURL: callbackUrl, disableRedirect: true },
    });
    if (!res.ok) return res;
    if (res.value.status !== 200) return err(failure(res.value, "AUTH_PROVIDER_UNAVAILABLE"));
    const url = (res.value.body as { url?: unknown } | undefined)?.url;
    const challenge = CHALLENGE_COOKIES.flatMap((name) => {
      const value = res.value.cookies.get(name);
      return value ? [`${name}=${value}`] : [];
    }).join("; ");
    if (typeof url !== "string" || !challenge) return unavailable();
    return ok({ redirectUrl: url, challenge });
  }

  // TODO(tarea 13): si Google entra con un correo que ya tiene contraseña sin verificar,
  // traducir lo que haga Neon a GOOGLE_EMAIL_CONFLICT (ADR 0003, «Pendiente de comprobar»).
  async exchangeGoogle(verifier: string, challenge: string): R<ProviderSession> {
    const parts = challenge.split("; ");
    if (!verifier || parts.length === 0 || !parts.every((p) => CHALLENGE.test(p))) {
      return err(authError("UNAUTHENTICATED"));
    }
    const res = await this.request(
      "GET",
      `/get-session?neon_auth_session_verifier=${encodeURIComponent(verifier)}`,
      { cookie: challenge },
    );
    if (!res.ok) return res;
    if (res.value.status !== 200 || !res.value.body) {
      return err(failure(res.value, "UNAUTHENTICATED"));
    }
    const token = res.value.cookies.get(SESSION_COOKIE);
    if (!token) return err(authError("UNAUTHENTICATED"));
    return this.session(token, isNewUser(res.value.body));
  }

  /** Local, con el JWKS: cualquier fallo (firma, caducidad, emisor, JWKS caído) es 401. */
  async verifyAccessToken(token: string): R<VerifiedAccessToken> {
    try {
      const { payload } = await jwtVerify(token, this.jwks, {
        issuer: this.issuer,
        audience: this.issuer,
        algorithms: ["EdDSA"],
      });
      if (typeof payload.sub !== "string" || typeof payload.email !== "string") {
        return err(authError("UNAUTHENTICATED"));
      }
      const name = typeof payload.name === "string" && payload.name ? payload.name : undefined;
      return ok({
        authId: payload.sub,
        email: payload.email,
        emailVerified: payload.emailVerified === true,
        ...(name ? { name } : {}),
      });
    } catch {
      return err(authError("UNAUTHENTICATED"));
    }
  }

  async deleteIdentity(authId: string): R<void> {
    const res = await this.adminRequest("/admin/remove-user", { userId: authId });
    if (!res.ok) return res;
    // Borrar algo que ya no existe deja el mismo resultado: idempotente.
    if (res.value.status === 200 || errorCode(res.value.body) === "USER_NOT_FOUND") {
      return ok(undefined);
    }
    return err(failure(res.value, "AUTH_PROVIDER_UNAVAILABLE"));
  }
}
