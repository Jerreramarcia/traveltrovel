import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { describe, expect, it, vi } from "vitest";
import { NeonAuthProvider } from "./neon-auth-provider.js";

const AUTH_URL = "https://ep-x.neonauth.test/neondb/auth";
const ISSUER = "https://ep-x.neonauth.test";
const JWKS_URL = `${AUTH_URL}/.well-known/jwks.json`;
const EMAIL = "ana.secreta@example.test";
const SESSION = "__Secure-neon-auth.session_token";

type Call = { method: string; path: string; headers: Record<string, string>; body: unknown };
type Reply = {
  status?: number;
  body?: unknown;
  cookies?: string[];
  headers?: Record<string, string>;
};
type Route = (call: Call) => Reply | Promise<Reply>;

/** `fetch` falso: enruta por `MÉTODO /ruta` y apunta cada llamada. */
function fakeFetch(routes: Record<string, Route>) {
  const calls: Call[] = [];
  const fn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    const method = init?.method ?? "GET";
    const call: Call = {
      method,
      path: url.pathname.replace("/neondb/auth", "") + url.search,
      headers: Object.fromEntries(new Headers(init?.headers).entries()),
      body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
    };
    calls.push(call);
    const route = routes[`${method} ${url.pathname.replace("/neondb/auth", "")}`];
    if (!route) return new Response(JSON.stringify({ code: "NOT_FOUND" }), { status: 404 });
    // Como el fetch real: si el AbortSignal salta, rechaza con su motivo (TimeoutError).
    const signal = init?.signal;
    const aborted = new Promise<never>((_, reject) => {
      signal?.addEventListener("abort", () => {
        reject(signal.reason as Error);
      });
    });
    const reply = await Promise.race([route(call), aborted]);
    const headers = new Headers(reply.headers);
    for (const c of reply.cookies ?? []) headers.append("Set-Cookie", c);
    const body = reply.body === undefined ? null : JSON.stringify(reply.body);
    return new Response(body, { status: reply.status ?? 200, headers });
  }) as typeof fetch;
  return { fn, calls };
}

const provider = (routes: Record<string, Route>, timeoutMs?: number) => {
  const fake = fakeFetch(routes);
  const auth = new NeonAuthProvider({
    authUrl: AUTH_URL,
    jwksUrl: JWKS_URL,
    origin: "https://api.test",
    admin: { email: "admin@example.test", password: "admin-clave-1" },
    fetch: fake.fn,
    ...(timeoutMs ? { timeoutMs } : {}),
  });
  return { auth, calls: fake.calls };
};

const sessionCookie = (v: string) => `${SESSION}=${v}; Max-Age=604800; Path=/; HttpOnly; Secure`;
const unsignedJwt = (claims: Record<string, unknown>) =>
  `e30.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.sig`;
const tokenRoute =
  (claims: Record<string, unknown> = {}): Route =>
  () => ({
    body: {
      token: unsignedJwt({ sub: "user-1", exp: 2_000_000_000, emailVerified: true, ...claims }),
    },
  });

describe("NeonAuthProvider: errores del proveedor", () => {
  it("un 5xx es AUTH_PROVIDER_UNAVAILABLE y el mensaje no lleva el correo", async () => {
    const { auth } = provider({
      "POST /sign-in/email": () => ({ status: 503, body: { message: `caído para ${EMAIL}` } }),
    });
    const r = await auth.signIn(EMAIL, "clave-segura-1");
    expect(!r.ok && r.error.code).toBe("AUTH_PROVIDER_UNAVAILABLE");
    expect(JSON.stringify(r)).not.toContain(EMAIL);
  });

  it("un timeout es AUTH_PROVIDER_UNAVAILABLE", async () => {
    const { auth } = provider(
      {
        // Nunca responde: solo el AbortSignal del adaptador lo corta.
        "POST /sign-up/email": () => new Promise<Reply>(() => {}),
      },
      50,
    );
    const r = await auth.register({ name: "Ana", email: EMAIL, password: "clave-segura-1" });
    expect(!r.ok && r.error.code).toBe("AUTH_PROVIDER_UNAVAILABLE");
  });

  it("un fallo de red es AUTH_PROVIDER_UNAVAILABLE sin el detalle", async () => {
    const { auth } = provider({
      "POST /forget-password/email-otp": () => {
        throw new TypeError(`fetch failed for ${EMAIL}`);
      },
    });
    const r = await auth.requestPasswordReset(EMAIL);
    expect(r).toEqual({
      ok: false,
      error: { code: "AUTH_PROVIDER_UNAVAILABLE", message: "AUTH_PROVIDER_UNAVAILABLE" },
    });
  });

  it("un 429 es RATE_LIMITED", async () => {
    const { auth } = provider({
      "POST /email-otp/verify-email": () => ({ status: 429, body: { code: "TOO_MANY_REQUESTS" } }),
    });
    const r = await auth.verifyEmail(EMAIL, "123456");
    expect(!r.ok && r.error.code).toBe("RATE_LIMITED");
  });

  it.each([
    ["INVALID_OTP", "INVALID_CODE"],
    ["OTP_EXPIRED", "EXPIRED_CODE"],
    ["TOO_MANY_ATTEMPTS", "EXPIRED_CODE"],
  ])("verifyEmail traduce %s a %s", async (neon, ours) => {
    const { auth } = provider({
      "POST /email-otp/verify-email": () => ({ status: 400, body: { code: neon, message: EMAIL } }),
    });
    const r = await auth.verifyEmail(EMAIL, "123456");
    expect(r).toEqual({ ok: false, error: { code: ours, message: ours } });
  });

  it("register: 422 USER_ALREADY_EXISTS es `exists`, nunca un error", async () => {
    const { auth } = provider({
      "POST /sign-up/email": () => ({
        status: 422,
        body: { code: "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL" },
      }),
    });
    expect(await auth.register({ name: "Ana", email: EMAIL, password: "clave-segura-1" })).toEqual({
      ok: true,
      value: { status: "exists" },
    });
  });

  it("register: alta nueva devuelve el id y cierra la sesión que abre Neon", async () => {
    const { auth, calls } = provider({
      "POST /sign-up/email": () => ({
        body: { user: { id: "user-1" } },
        cookies: [sessionCookie("s1.f")],
      }),
      "POST /sign-out": () => ({ body: { success: true } }),
    });
    const r = await auth.register({ name: "Ana", email: EMAIL, password: "clave-segura-1" });
    expect(r).toEqual({ ok: true, value: { status: "created", authId: "user-1" } });
    expect(calls.at(-1)).toMatchObject({
      path: "/sign-out",
      headers: { cookie: `${SESSION}=s1.f` },
    });
  });

  it("register: PASSWORD_TOO_SHORT es WEAK_PASSWORD", async () => {
    const { auth } = provider({
      "POST /sign-up/email": () => ({ status: 400, body: { code: "PASSWORD_TOO_SHORT" } }),
    });
    const r = await auth.register({ name: "Ana", email: EMAIL, password: "x" });
    expect(!r.ok && r.error.code).toBe("WEAK_PASSWORD");
  });

  it("deleteIdentity: si la cuenta de servicio no entra es AUTH_PROVIDER_UNAVAILABLE, no INVALID_CREDENTIALS", async () => {
    const { auth } = provider({
      "POST /sign-in/email": () => ({ status: 401, body: { code: "INVALID_EMAIL_OR_PASSWORD" } }),
    });
    const r = await auth.deleteIdentity("user-1");
    expect(!r.ok && r.error.code).toBe("AUTH_PROVIDER_UNAVAILABLE");
  });

  it("deleteIdentity: USER_NOT_FOUND cuenta como borrado y la sesión admin se conserva", async () => {
    const { auth, calls } = provider({
      "POST /sign-in/email": () => ({ cookies: [sessionCookie("admin.sig")] }),
      "POST /admin/remove-user": () => ({ status: 404, body: { code: "USER_NOT_FOUND" } }),
    });
    expect(await auth.deleteIdentity("user-1")).toEqual({ ok: true, value: undefined });
    expect(calls.map((c) => c.path)).toEqual(["/sign-in/email", "/admin/remove-user"]);
    expect(calls[1]?.headers.cookie).toBe(`${SESSION}=admin.sig`);
  });
});

describe("NeonAuthProvider: peticiones", () => {
  it("toda petición lleva Origin y el refreshToken va como cookie de sesión", async () => {
    const { auth, calls } = provider({ "GET /token": tokenRoute() });
    const r = await auth.refresh("tok.sig");
    expect(r.ok && r.value).toMatchObject({
      authId: "user-1",
      refreshToken: "tok.sig",
      emailVerified: true,
      accessTokenExpiresAt: new Date(2_000_000_000 * 1000),
    });
    expect(calls[0]?.headers).toMatchObject({
      origin: "https://api.test",
      cookie: `${SESSION}=tok.sig`,
    });
  });

  it("un refreshToken con `;` no llega a Neon: UNAUTHENTICATED", async () => {
    const { auth, calls } = provider({ "GET /token": tokenRoute() });
    const r = await auth.refresh("x; otra=cookie");
    expect(!r.ok && r.error.code).toBe("UNAUTHENTICATED");
    expect(calls).toHaveLength(0);
  });

  it("refresh con sesión caducada: UNAUTHENTICATED", async () => {
    const { auth } = provider({
      "GET /token": () => ({ status: 401, body: { code: "UNAUTHORIZED" } }),
    });
    const r = await auth.refresh("tok.sig");
    expect(!r.ok && r.error.code).toBe("UNAUTHENTICATED");
  });

  it("startGoogle une las dos cookies del challenge; exchangeGoogle las reenvía y calcula isNewUser", async () => {
    const { auth, calls } = provider({
      "POST /sign-in/social": () => ({
        body: { url: `${AUTH_URL}/sign-in/social/init?token=t` },
        cookies: [
          "__Secure-neon-auth.session_challenge=c1; Path=/",
          "__Secure-neon-auth.session_challange=c1; Path=/",
        ],
      }),
      "GET /get-session": () => ({
        body: {
          user: { createdAt: "2026-12-19T10:00:00.000Z" },
          session: { createdAt: "2026-12-19T10:00:05.000Z" },
        },
        cookies: [sessionCookie("g.sig")],
      }),
      "GET /token": tokenRoute(),
    });
    const started = await auth.startGoogle("https://api.test/v1/identidad/google/vuelta");
    if (!started.ok) throw new Error("startGoogle falló");
    expect(started.value.challenge).toBe(
      "__Secure-neon-auth.session_challenge=c1; __Secure-neon-auth.session_challange=c1",
    );
    const s = await auth.exchangeGoogle("v/1", started.value.challenge);
    expect(s.ok && s.value).toMatchObject({ isNewUser: true, refreshToken: "g.sig" });
    expect(calls[1]).toMatchObject({
      path: "/get-session?neon_auth_session_verifier=v%2F1",
      headers: { cookie: started.value.challenge },
    });
  });

  it("exchangeGoogle: usuario antiguo no es nuevo; challenge manipulado no llega a Neon", async () => {
    const { auth, calls } = provider({
      "GET /get-session": () => ({
        body: {
          user: { createdAt: "2026-01-01T00:00:00.000Z" },
          session: { createdAt: "2026-12-19T10:00:00.000Z" },
        },
        cookies: [sessionCookie("g.sig")],
      }),
      "GET /token": tokenRoute(),
    });
    const s = await auth.exchangeGoogle("v", "__Secure-neon-auth.session_challenge=c1");
    expect(s.ok && s.value.isNewUser).toBe(false);
    const bad = await auth.exchangeGoogle("v", `${SESSION}=robada`);
    expect(!bad.ok && bad.error.code).toBe("UNAUTHENTICATED");
    expect(calls).toHaveLength(2);
  });

  it("unlinkGoogle: suplanta al usuario, quita Google por su accountId y cierra la sesión suplantada", async () => {
    const { auth, calls } = provider({
      "POST /sign-in/email": () => ({ cookies: [sessionCookie("admin.sig")] }),
      "POST /admin/impersonate-user": () => ({
        cookies: [`${SESSION}=; Max-Age=0`, sessionCookie("imp.sig")],
      }),
      "GET /list-accounts": () => ({
        body: [
          { providerId: "credential", accountId: "user-1" },
          { providerId: "google", accountId: "g-123" },
        ],
      }),
      "POST /unlink-account": () => ({ body: { status: true } }),
      "POST /sign-out": () => ({ body: { success: true } }),
    });
    expect(await auth.unlinkGoogle("user-1")).toEqual({ ok: true, value: undefined });
    const unlink = calls.find((c) => c.path === "/unlink-account");
    expect(unlink).toMatchObject({
      body: { providerId: "google", accountId: "g-123" },
      headers: { cookie: `${SESSION}=imp.sig` },
    });
    expect(calls.filter((c) => c.path === "/sign-out").map((c) => c.headers.cookie)).toEqual([
      `${SESSION}=imp.sig`,
    ]);
  });
});

describe("NeonAuthProvider: sesión de la cuenta de servicio", () => {
  let adminSignIns = 0;
  const routes = (impersonate: Route): Record<string, Route> => ({
    "POST /sign-in/email": () => {
      adminSignIns++;
      return { cookies: [sessionCookie(`admin${String(adminSignIns)}.sig`)] };
    },
    "POST /admin/impersonate-user": impersonate,
    "GET /list-accounts": () => ({ body: [{ providerId: "credential", accountId: "user-1" }] }),
    "POST /sign-out": () => ({ body: { success: true } }),
  });
  const impersonated: Route = () => ({ cookies: [sessionCookie("imp.sig")] });

  it("dos listLoginMethods seguidos entran con la cuenta de servicio una sola vez", async () => {
    adminSignIns = 0;
    const { auth, calls } = provider(routes(impersonated));
    expect(await auth.listLoginMethods("user-1")).toEqual({ ok: true, value: ["password"] });
    expect(await auth.listLoginMethods("user-1")).toEqual({ ok: true, value: ["password"] });
    expect(calls.filter((c) => c.path === "/sign-in/email")).toHaveLength(1);
    // Solo se cierran las sesiones suplantadas, nunca la del admin.
    expect(calls.filter((c) => c.path === "/sign-out").map((c) => c.headers.cookie)).toEqual([
      `${SESSION}=imp.sig`,
      `${SESSION}=imp.sig`,
    ]);
  });

  it("si Neon da 401 a la sesión admin, entra otra vez una sola vez y repite la llamada", async () => {
    adminSignIns = 0;
    const { auth, calls } = provider(
      routes((call) =>
        call.headers.cookie === `${SESSION}=admin1.sig`
          ? { status: 401, body: { code: "UNAUTHORIZED" } }
          : { cookies: [sessionCookie("imp.sig")] },
      ),
    );
    expect(await auth.listLoginMethods("user-1")).toEqual({ ok: true, value: ["password"] });
    expect(calls.map((c) => c.path)).toEqual([
      "/sign-in/email",
      "/admin/impersonate-user",
      "/sign-in/email",
      "/admin/impersonate-user",
      "/list-accounts",
      "/sign-out",
    ]);
  });

  it("si el 401 se repite tras volver a entrar, no hay más reintentos", async () => {
    adminSignIns = 0;
    const { auth, calls } = provider(
      routes(() => ({ status: 401, body: { code: "UNAUTHORIZED" } })),
    );
    const r = await auth.listLoginMethods("user-1");
    expect(!r.ok && r.error.code).toBe("AUTH_PROVIDER_UNAVAILABLE");
    expect(calls.filter((c) => c.path === "/sign-in/email")).toHaveLength(2);
  });

  it("la sesión suplantada se cierra aunque la operación interna lance", async () => {
    adminSignIns = 0;
    const { auth, calls } = provider(routes(impersonated));
    vi.spyOn(auth as unknown as { accounts: () => Promise<never> }, "accounts").mockRejectedValue(
      new Error("fallo interno"),
    );
    await expect(auth.listLoginMethods("user-1")).rejects.toThrow("fallo interno");
    expect(calls.at(-1)).toMatchObject({
      path: "/sign-out",
      headers: { cookie: `${SESSION}=imp.sig` },
    });
  });
});

describe("NeonAuthProvider: verifyAccessToken", () => {
  const setup = async (jwksStatus = 200) => {
    const { publicKey, privateKey } = await generateKeyPair("EdDSA", { crv: "Ed25519" });
    const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "EdDSA" };
    const { auth } = provider({
      "GET /.well-known/jwks.json": () => ({ status: jwksStatus, body: { keys: [jwk] } }),
    });
    const sign = (
      claims: Record<string, unknown>,
      opts: { iss?: string; aud?: string; exp?: string } = {},
    ) =>
      new SignJWT(claims)
        .setProtectedHeader({ alg: "EdDSA", kid: "k1" })
        .setSubject("user-1")
        .setIssuer(opts.iss ?? ISSUER)
        .setAudience(opts.aud ?? opts.iss ?? ISSUER)
        .setIssuedAt()
        .setExpirationTime(opts.exp ?? "15m")
        .sign(privateKey);
    return { auth, sign };
  };

  it("token válido: authId, email, emailVerified y name", async () => {
    const { auth, sign } = await setup();
    const r = await auth.verifyAccessToken(
      await sign({ email: EMAIL, emailVerified: true, name: "Ana" }),
    );
    expect(r).toEqual({
      ok: true,
      value: { authId: "user-1", email: EMAIL, emailVerified: true, name: "Ana" },
    });
  });

  it.each([
    ["de otra rama (otro emisor)", { iss: "https://ep-otra.neonauth.test" }],
    ["con el emisor bueno y otra audiencia", { aud: "https://otra-api.test" }],
    ["caducado", { exp: "-1m" }],
  ])("token %s: UNAUTHENTICATED", async (_, opts) => {
    const { auth, sign } = await setup();
    const r = await auth.verifyAccessToken(await sign({ email: EMAIL }, opts));
    expect(!r.ok && r.error.code).toBe("UNAUTHENTICATED");
  });

  it("JWKS que no responde o token basura: UNAUTHENTICATED, sin lanzar", async () => {
    const { auth, sign } = await setup(500);
    const r = await auth.verifyAccessToken(await sign({ email: EMAIL }));
    expect(!r.ok && r.error.code).toBe("UNAUTHENTICATED");
    const garbage = await auth.verifyAccessToken("no-es-un-jwt");
    expect(!garbage.ok && garbage.error.code).toBe("UNAUTHENTICATED");
  });
});
