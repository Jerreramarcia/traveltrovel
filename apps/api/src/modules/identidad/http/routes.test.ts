import { SessionSchema } from "@app/contracts";
import type { DomainEvent } from "@app/shared";
import { describe, expect, it } from "vitest";
import { createApp } from "../../../app.js";
import { InMemorySettingsRepository } from "../../sistema/index.js";
import type { Environment } from "../../../platform/config.js";
import { testConfig, testIdentidad } from "../../../test-support.js";

const EMAIL = "ana@example.test";
const PASSWORD = "clave-segura-1";
const DOCS = ["terminos-uso@2026-12-19", "privacidad@2026-12-19", "mayoria-edad@2026-12-19"];

function setup(environment: Environment = "local") {
  const identidad = testIdentidad();
  const published: DomainEvent[] = [];
  identidad.events.subscribe("identidad.AccountRegistered", (e) => {
    published.push(e);
    return Promise.resolve();
  });
  const app = createApp({
    config: testConfig({ environment }),
    settings: new InMemorySettingsRepository("0.1.0"),
    errorReporter: { capture() {} },
    logger: { info() {}, error() {} },
    auth: identidad.auth,
    events: identidad.events,
    rateLimiter: identidad.rateLimiter,
    profiles: identidad.profiles,
    profileRepository: identidad.profileRepository,
    acceptanceRepository: identidad.acceptanceRepository,
    geocoding: identidad.geocoding,
    mapLinks: identidad.mapLinks,
    travelEstimator: identidad.travelEstimator,
    tripRepository: identidad.tripRepository,
    groupRepository: identidad.groupRepository,
    notificationRepository: identidad.notificationRepository,
    expenseRepository: identidad.expenseRepository,
    exchangeRates: identidad.exchangeRates,
    receiptOcr: identidad.receiptOcr,
    timeZones: identidad.timeZones,
    bookingRepository: identidad.bookingRepository,
    photoRepository: identidad.photoRepository,
    videoRepository: identidad.videoRepository,
    memoryRepository: identidad.memoryRepository,
    planMediaRepository: identidad.planMediaRepository,
    planRepository: identidad.planRepository,
    searchIndex: identidad.searchIndex,
    savedRepository: identidad.savedRepository,
    reviewRepository: identidad.reviewRepository,
    reportRepository: identidad.reportRepository,
    fileStorage: identidad.fileStorage,
    now: () => identidad.clock.now,
  });

  const call = (
    method: string,
    path: string,
    { body, headers }: { body?: unknown; headers?: Record<string, string> } = {},
  ) =>
    app.request(path, {
      method,
      headers: {
        "cf-connecting-ip": "203.0.113.7",
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...headers,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  const post = (path: string, body?: unknown, headers?: Record<string, string>) =>
    call("POST", path, { body: body ?? {}, ...(headers ? { headers } : {}) });
  const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

  /** Registro + verificación: devuelve la sesión. */
  async function signUp(email = EMAIL) {
    await post("/v1/identidad/registro", {
      name: "Ana",
      email,
      password: PASSWORD,
      acceptedDocuments: DOCS,
    });
    const res = await post("/v1/identidad/verificar", {
      email,
      code: identidad.auth.readCode(email),
    });
    return SessionSchema.parse(await res.json());
  }

  return { app, call, post, bearer, signUp, published, ...identidad };
}

const errorCode = async (res: Response) =>
  (await res.json<{ error: { code: string } }>()).error.code;

describe("registro", () => {
  it("responde 202 sin cuerpo y publica AccountRegistered", async () => {
    const { post, published } = setup();
    const res = await post("/v1/identidad/registro", {
      name: "Ana",
      email: EMAIL,
      password: PASSWORD,
      acceptedDocuments: DOCS,
    });
    expect(res.status).toBe(202);
    expect(published).toHaveLength(1);
  });

  it("responde igual con un correo nuevo y con uno que ya existe", async () => {
    const { post, signUp } = setup();
    const body = { name: "Ana", password: PASSWORD, acceptedDocuments: DOCS };
    const fresh = await post("/v1/identidad/registro", { ...body, email: "nuevo@example.test" });
    await signUp(EMAIL);
    const existing = await post("/v1/identidad/registro", { ...body, email: EMAIL });
    expect(existing.status).toBe(fresh.status);
    expect(await existing.text()).toBe(await fresh.text());
  });

  it("rechaza sin los documentos legales con 400 INVALID_REQUEST", async () => {
    const { post } = setup();
    const res = await post("/v1/identidad/registro", {
      name: "Ana",
      email: EMAIL,
      password: PASSWORD,
      acceptedDocuments: [],
    });
    expect(res.status).toBe(400);
    expect(await errorCode(res)).toBe("INVALID_REQUEST");
  });

  it("limita a 3 por correo en 10 minutos", async () => {
    const { post } = setup();
    const body = { name: "Ana", email: EMAIL, password: PASSWORD, acceptedDocuments: DOCS };
    for (let i = 0; i < 3; i++) {
      expect((await post("/v1/identidad/registro", body)).status).toBe(202);
    }
    const res = await post("/v1/identidad/registro", body);
    expect(res.status).toBe(429);
    expect(await errorCode(res)).toBe("RATE_LIMITED");
  });

  it("limita a 20 por IP aunque cambie el correo", async () => {
    const { post } = setup();
    for (let i = 0; i < 20; i++) {
      const res = await post("/v1/identidad/registro", {
        name: "Ana",
        email: `u${String(i)}@example.test`,
        password: PASSWORD,
        acceptedDocuments: DOCS,
      });
      expect(res.status).toBe(202);
    }
    const res = await post("/v1/identidad/registro", {
      name: "Ana",
      email: "otro@example.test",
      password: PASSWORD,
      acceptedDocuments: DOCS,
    });
    expect(res.status).toBe(429);
  });

  it("503 AUTH_PROVIDER_UNAVAILABLE si el proveedor cae", async () => {
    const { post, auth } = setup();
    auth.outage(true);
    const res = await post("/v1/identidad/registro", {
      name: "Ana",
      email: EMAIL,
      password: PASSWORD,
      acceptedDocuments: DOCS,
    });
    expect(res.status).toBe(503);
    expect(await errorCode(res)).toBe("AUTH_PROVIDER_UNAVAILABLE");
  });
});

describe("verificar", () => {
  it("con el código bueno devuelve la sesión", async () => {
    const { signUp } = setup();
    const session = await signUp();
    expect(session.user.emailVerified).toBe(true);
    expect(session.isNewUser).toBe(false);
    expect(new Date(session.accessTokenExpiresAt).getTime()).toBeGreaterThan(0);
  });

  it("con un código malo, 400 INVALID_CODE; caducado, 400 EXPIRED_CODE", async () => {
    const { post, auth } = setup();
    await post("/v1/identidad/registro", {
      name: "Ana",
      email: EMAIL,
      password: PASSWORD,
      acceptedDocuments: DOCS,
    });
    const bad = await post("/v1/identidad/verificar", { email: EMAIL, code: "000000" });
    expect(bad.status).toBe(400);
    expect(await errorCode(bad)).toBe("INVALID_CODE");
    auth.expireCodes();
    const expired = await post("/v1/identidad/verificar", { email: EMAIL, code: "123456" });
    expect(expired.status).toBe(400);
    expect(await errorCode(expired)).toBe("EXPIRED_CODE");
  });

  it("el sexto intento en 10 minutos da 429 RATE_LIMITED", async () => {
    const { post } = setup();
    for (let i = 0; i < 5; i++) {
      expect((await post("/v1/identidad/verificar", { email: EMAIL, code: "000000" })).status).toBe(
        400,
      );
    }
    const res = await post("/v1/identidad/verificar", { email: EMAIL, code: "000000" });
    expect(res.status).toBe(429);
  });
});

describe("reenviar-codigo", () => {
  it("responde 202 exista o no el correo", async () => {
    const { post, signUp } = setup();
    await signUp(EMAIL);
    const known = await post("/v1/identidad/reenviar-codigo", { email: EMAIL });
    const unknown = await post("/v1/identidad/reenviar-codigo", { email: "nadie@example.test" });
    expect(known.status).toBe(202);
    expect(unknown.status).toBe(202);
    expect(await unknown.text()).toBe(await known.text());
  });

  it("el cuarto en 10 minutos por correo da 429", async () => {
    const { post } = setup();
    for (let i = 0; i < 3; i++) {
      expect((await post("/v1/identidad/reenviar-codigo", { email: EMAIL })).status).toBe(202);
    }
    expect((await post("/v1/identidad/reenviar-codigo", { email: EMAIL })).status).toBe(429);
  });
});

describe("entrar", () => {
  it("con las credenciales buenas devuelve la sesión con el id del perfil", async () => {
    const { post, signUp } = setup();
    await signUp();
    const res = await post("/v1/identidad/entrar", { email: EMAIL, password: PASSWORD });
    expect(res.status).toBe(200);
    const session = SessionSchema.parse(await res.json());
    expect(session.user.id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("con contraseña mala, 401 INVALID_CREDENTIALS", async () => {
    const { post, signUp } = setup();
    await signUp();
    const res = await post("/v1/identidad/entrar", { email: EMAIL, password: "otra-clave-9" });
    expect(res.status).toBe(401);
    expect(await errorCode(res)).toBe("INVALID_CREDENTIALS");
  });

  it("el sexto entrar en 10 minutos da 429 RATE_LIMITED, y pasada la ventana vuelve a dejar", async () => {
    const { post, clock } = setup();
    for (let i = 0; i < 5; i++) {
      const res = await post("/v1/identidad/entrar", { email: EMAIL, password: "mala-clave-1" });
      expect(res.status).toBe(401);
    }
    const sixth = await post("/v1/identidad/entrar", { email: EMAIL, password: "mala-clave-1" });
    expect(sixth.status).toBe(429);
    expect(await errorCode(sixth)).toBe("RATE_LIMITED");
    clock.now += 10 * 60 * 1000;
    const later = await post("/v1/identidad/entrar", { email: EMAIL, password: "mala-clave-1" });
    expect(later.status).toBe(401);
  });

  it("cuenta por correo e IP: otra IP o otro correo tienen su propio cupo", async () => {
    const { post, clock } = setup();
    for (let i = 0; i < 5; i++) {
      await post("/v1/identidad/entrar", { email: EMAIL, password: "mala-clave-1" });
    }
    const otherIp = await post(
      "/v1/identidad/entrar",
      { email: EMAIL, password: "mala-clave-1" },
      { "cf-connecting-ip": "198.51.100.9" },
    );
    expect(otherIp.status).toBe(401);
    // Pasado el minuto del límite por IP; el del correo (10 min) sigue activo para EMAIL.
    clock.now += 60 * 1000;
    const otherEmail = await post("/v1/identidad/entrar", {
      email: "otro@example.test",
      password: "mala-clave-1",
    });
    expect(otherEmail.status).toBe(401);
  });

  it("limita por IP: el sexto entrar en un minuto, aunque cada uno use otro correo, da 429", async () => {
    const { post, clock } = setup();
    for (let i = 0; i < 5; i++) {
      const res = await post("/v1/identidad/entrar", {
        email: `persona-${String(i)}@example.test`,
        password: "mala-clave-1",
      });
      expect(res.status).toBe(401);
    }
    const sixth = await post("/v1/identidad/entrar", {
      email: "persona-5@example.test",
      password: "mala-clave-1",
    });
    expect(sixth.status).toBe(429);
    expect(await errorCode(sixth)).toBe("RATE_LIMITED");
    const otherIp = await post(
      "/v1/identidad/entrar",
      { email: "persona-5@example.test", password: "mala-clave-1" },
      { "cf-connecting-ip": "198.51.100.9" },
    );
    expect(otherIp.status).toBe(401);
    clock.now += 60 * 1000;
    const later = await post("/v1/identidad/entrar", {
      email: "persona-6@example.test",
      password: "mala-clave-1",
    });
    expect(later.status).toBe(401);
  });

  it("503 AUTH_PROVIDER_UNAVAILABLE si el proveedor cae", async () => {
    const { post, auth } = setup();
    auth.outage(true);
    const res = await post("/v1/identidad/entrar", { email: EMAIL, password: PASSWORD });
    expect(res.status).toBe(503);
  });
});

describe("renovar", () => {
  it("devuelve una sesión nueva con un refreshToken válido", async () => {
    const { post, signUp } = setup();
    const session = await signUp();
    const res = await post("/v1/identidad/renovar", { refreshToken: session.refreshToken });
    expect(res.status).toBe(200);
    expect(SessionSchema.parse(await res.json()).user.id).toBe(session.user.id);
  });

  it("con uno inválido, 401 UNAUTHENTICATED", async () => {
    const { post } = setup();
    const res = await post("/v1/identidad/renovar", { refreshToken: "basura" });
    expect(res.status).toBe(401);
    expect(await errorCode(res)).toBe("UNAUTHENTICATED");
  });
});

describe("salir", () => {
  it("sin Bearer, con el token de renovación, cierra la sesión (204) y deja de valer", async () => {
    const { post, signUp } = setup();
    const session = await signUp();
    const res = await post("/v1/identidad/salir", undefined, {
      "x-refresh-token": session.refreshToken,
    });
    expect(res.status).toBe(204);
    const again = await post("/v1/identidad/renovar", { refreshToken: session.refreshToken });
    expect(again.status).toBe(401);
  });

  it("con un Bearer caducado o basura también cierra: el token de renovación identifica la sesión", async () => {
    const { post, signUp, bearer } = setup();
    const session = await signUp();
    const res = await post("/v1/identidad/salir", undefined, {
      ...bearer("caducado"),
      "x-refresh-token": session.refreshToken,
    });
    expect(res.status).toBe(204);
    expect(
      (await post("/v1/identidad/renovar", { refreshToken: session.refreshToken })).status,
    ).toBe(401);
  });

  it("sin x-refresh-token, 400 INVALID_REQUEST", async () => {
    const { post } = setup();
    const res = await post("/v1/identidad/salir");
    expect(res.status).toBe(400);
    expect(await errorCode(res)).toBe("INVALID_REQUEST");
  });

  it("con un token inválido responde 204 igual, sin filtrar nada", async () => {
    const { post } = setup();
    const res = await post("/v1/identidad/salir", undefined, { "x-refresh-token": "basura" });
    expect(res.status).toBe(204);
    expect(await res.text()).toBe("");
  });

  it("limita por IP: el intento 11 en 10 minutos da 429 RATE_LIMITED", async () => {
    const { post } = setup();
    const headers = { "x-refresh-token": "basura" };
    for (let i = 0; i < 10; i++) {
      expect((await post("/v1/identidad/salir", undefined, headers)).status).toBe(204);
    }
    const res = await post("/v1/identidad/salir", undefined, headers);
    expect(res.status).toBe(429);
    expect(await errorCode(res)).toBe("RATE_LIMITED");
  });
});

describe("recuperar y nueva-clave", () => {
  it("recuperar responde 202 exista o no el correo", async () => {
    const { post, signUp } = setup();
    await signUp();
    const known = await post("/v1/identidad/recuperar", { email: EMAIL });
    const unknown = await post("/v1/identidad/recuperar", { email: "nadie@example.test" });
    expect(known.status).toBe(202);
    expect(unknown.status).toBe(202);
    expect(await unknown.text()).toBe(await known.text());
  });

  it("nueva-clave con el código cambia la contraseña (204) y la vieja deja de valer", async () => {
    const { post, signUp, auth } = setup();
    await signUp();
    await post("/v1/identidad/recuperar", { email: EMAIL });
    const res = await post("/v1/identidad/nueva-clave", {
      email: EMAIL,
      code: auth.readCode(EMAIL),
      password: "clave-nueva-2",
    });
    expect(res.status).toBe(204);
    expect((await post("/v1/identidad/entrar", { email: EMAIL, password: PASSWORD })).status).toBe(
      401,
    );
    expect(
      (await post("/v1/identidad/entrar", { email: EMAIL, password: "clave-nueva-2" })).status,
    ).toBe(200);
  });

  it("nueva-clave con un código malo, 400 INVALID_CODE", async () => {
    const { post, signUp } = setup();
    await signUp();
    const res = await post("/v1/identidad/nueva-clave", {
      email: EMAIL,
      code: "000000",
      password: "clave-nueva-2",
    });
    expect(res.status).toBe(400);
    expect(await errorCode(res)).toBe("INVALID_CODE");
  });

  it("nueva-clave: el sexto intento da 429", async () => {
    const { post } = setup();
    for (let i = 0; i < 5; i++) {
      await post("/v1/identidad/nueva-clave", {
        email: EMAIL,
        code: "000000",
        password: "clave-nueva-2",
      });
    }
    const res = await post("/v1/identidad/nueva-clave", {
      email: EMAIL,
      code: "000000",
      password: "clave-nueva-2",
    });
    expect(res.status).toBe(429);
  });
});

describe("cambiar-clave", () => {
  it("cambia la contraseña y devuelve una sesión nueva; la anterior queda invalidada", async () => {
    const { post, signUp, bearer } = setup();
    const session = await signUp();
    const res = await post(
      "/v1/identidad/cambiar-clave",
      { currentPassword: PASSWORD, newPassword: "clave-nueva-2" },
      { ...bearer(session.accessToken), "x-refresh-token": session.refreshToken },
    );
    expect(res.status).toBe(200);
    const next = SessionSchema.parse(await res.json());
    expect(next.refreshToken).not.toBe(session.refreshToken);
    const old = await post("/v1/identidad/renovar", { refreshToken: session.refreshToken });
    expect(old.status).toBe(401);
  });

  it("con la contraseña actual mala, 401 INVALID_CREDENTIALS", async () => {
    const { post, signUp, bearer } = setup();
    const session = await signUp();
    const res = await post(
      "/v1/identidad/cambiar-clave",
      { currentPassword: "mala-clave-1", newPassword: "clave-nueva-2" },
      { ...bearer(session.accessToken), "x-refresh-token": session.refreshToken },
    );
    expect(res.status).toBe(401);
    expect(await errorCode(res)).toBe("INVALID_CREDENTIALS");
  });

  it("con el refresh token de otra cuenta, 401 UNAUTHENTICATED y esa contraseña no cambia", async () => {
    const { post, signUp, bearer } = setup();
    const mine = await signUp("mia@example.test");
    const other = await signUp("otra@example.test");
    const res = await post(
      "/v1/identidad/cambiar-clave",
      { currentPassword: PASSWORD, newPassword: "clave-nueva-2" },
      { ...bearer(mine.accessToken), "x-refresh-token": other.refreshToken },
    );
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({
      error: { code: "UNAUTHENTICATED", message: "No autenticado" },
    });
    const login = await post("/v1/identidad/entrar", {
      email: "otra@example.test",
      password: PASSWORD,
    });
    expect(login.status).toBe(200);
  });

  it("sin Bearer, 401; sin x-refresh-token, 400 INVALID_REQUEST", async () => {
    const { post, signUp, bearer } = setup();
    const session = await signUp();
    const body = { currentPassword: PASSWORD, newPassword: "clave-nueva-2" };
    expect((await post("/v1/identidad/cambiar-clave", body)).status).toBe(401);
    const res = await post("/v1/identidad/cambiar-clave", body, bearer(session.accessToken));
    expect(res.status).toBe(400);
    expect(await errorCode(res)).toBe("INVALID_REQUEST");
  });

  it("el sexto intento en 10 minutos da 429", async () => {
    const { post, signUp, bearer } = setup();
    const session = await signUp();
    const headers = { ...bearer(session.accessToken), "x-refresh-token": session.refreshToken };
    const body = { currentPassword: "mala-clave-1", newPassword: "clave-nueva-2" };
    for (let i = 0; i < 5; i++) {
      expect((await post("/v1/identidad/cambiar-clave", body, headers)).status).toBe(401);
    }
    expect((await post("/v1/identidad/cambiar-clave", body, headers)).status).toBe(429);
  });
});

describe("rutas privadas sin sesión válida", () => {
  it("Bearer basura o caducado: 401 UNAUTHENTICATED sin detalle", async () => {
    const { call, signUp, bearer, clock } = setup();
    const session = await signUp();
    const garbage = await call("GET", "/v1/identidad/cuentas", { headers: bearer("basura") });
    expect(garbage.status).toBe(401);
    expect(await garbage.json()).toEqual({
      error: { code: "UNAUTHENTICATED", message: "No autenticado" },
    });
    clock.now += 16 * 60 * 1000;
    const expired = await call("GET", "/v1/identidad/cuentas", {
      headers: bearer(session.accessToken),
    });
    expect(expired.status).toBe(401);
    expect(await errorCode(expired)).toBe("UNAUTHENTICATED");
  });

  it("sin cabecera, 401", async () => {
    const { call } = setup();
    expect((await call("GET", "/v1/identidad/cuentas")).status).toBe(401);
    expect((await call("DELETE", "/v1/identidad/cuentas/google")).status).toBe(401);
  });
});

describe("cuentas", () => {
  it("lista los métodos de acceso", async () => {
    const { call, signUp, bearer } = setup();
    const session = await signUp();
    const res = await call("GET", "/v1/identidad/cuentas", {
      headers: bearer(session.accessToken),
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ methods: ["password"] });
  });

  it("desconectar Google sin Google que quitar da 409 LAST_LOGIN_METHOD", async () => {
    const { call, signUp, bearer } = setup();
    const session = await signUp();
    const res = await call("DELETE", "/v1/identidad/cuentas/google", {
      headers: bearer(session.accessToken),
    });
    expect(res.status).toBe(409);
    expect(await errorCode(res)).toBe("LAST_LOGIN_METHOD");
  });
});

describe("google", () => {
  async function startGoogle(
    ctx: ReturnType<typeof setup>,
    returnTo = "traveltrovel://auth/google",
  ) {
    const res = await ctx.call(
      "GET",
      `/v1/identidad/google/iniciar?returnTo=${encodeURIComponent(returnTo)}`,
    );
    return res;
  }

  it("iniciar devuelve JSON { url, challenge } con la vuelta firmada como callbackURL", async () => {
    const ctx = setup();
    const res = await startGoogle(ctx);
    expect(res.status).toBe(200);
    const body = await res.json<{ url: string; challenge: string }>();
    expect(body.challenge).toBeTruthy();
    const callback = new URL(body.url).searchParams.get("callback") ?? "";
    expect(callback.startsWith("http://localhost/v1/identidad/google/vuelta?state=")).toBe(true);
  });

  it("iniciar rechaza un returnTo ajeno con 400", async () => {
    const ctx = setup();
    const res = await ctx.call("GET", "/v1/identidad/google/iniciar?returnTo=https://evil.example");
    expect(res.status).toBe(400);
    expect(await errorCode(res)).toBe("INVALID_REQUEST");
  });

  it("exp:// y exps:// valen fuera de producción y no en producción", async () => {
    const dev = setup("staging");
    expect((await startGoogle(dev, "exps://x.on.expo.app/--/auth/google")).status).toBe(200);
    expect((await startGoogle(dev, "exp://192.168.1.2:8081/--/auth/google")).status).toBe(200);
    const prod = setup("production");
    expect((await startGoogle(prod, "exps://x.on.expo.app/--/auth/google")).status).toBe(400);
    expect((await startGoogle(prod, "traveltrovel://auth/google")).status).toBe(200);
  });

  async function stateFrom(ctx: ReturnType<typeof setup>, returnTo?: string) {
    const body = await (await startGoogle(ctx, returnTo)).json<{ url: string }>();
    const callback = new URL(new URL(body.url).searchParams.get("callback") ?? "");
    return callback.searchParams.get("state") ?? "";
  }

  it("vuelta con state válido devuelve HTML que redirige a returnTo con el verificador", async () => {
    const ctx = setup();
    const state = await stateFrom(ctx);
    const res = await ctx.call(
      "GET",
      `/v1/identidad/google/vuelta?state=${state}&neon_auth_session_verifier=ver%22%3E%3Cx`,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
    expect(res.headers.get("content-security-policy")).toBe("default-src 'none'");
    expect(res.headers.get("cache-control")).toBe("no-store");
    const html = await res.text();
    expect(html).toContain('http-equiv="refresh"');
    expect(html).toContain("traveltrovel://auth/google?neon_auth_session_verifier=ver%22%3E%3Cx");
    expect(html).not.toContain("<script");
    expect(html).not.toContain('ver"><x');
  });

  it("vuelta con state manipulado, ausente o caducado da 400", async () => {
    const ctx = setup();
    const state = await stateFrom(ctx);
    const tampered = `${state.slice(0, -2)}${state.endsWith("AA") ? "BB" : "AA"}`;
    for (const bad of [tampered, "", "x.y"]) {
      const res = await ctx.call(
        "GET",
        `/v1/identidad/google/vuelta?state=${bad}&neon_auth_session_verifier=v`,
      );
      expect(res.status).toBe(400);
      expect(await errorCode(res)).toBe("INVALID_REQUEST");
    }
    const none = await ctx.call("GET", "/v1/identidad/google/vuelta?neon_auth_session_verifier=v");
    expect(none.status).toBe(400);
    ctx.clock.now += 11 * 60 * 1000;
    const expired = await ctx.call(
      "GET",
      `/v1/identidad/google/vuelta?state=${state}&neon_auth_session_verifier=v`,
    );
    expect(expired.status).toBe(400);
  });

  it("canjear con verificador y challenge devuelve la sesión y publica el alta", async () => {
    const ctx = setup();
    const { challenge } = await (await startGoogle(ctx)).json<{ challenge: string }>();
    const res = await ctx.post("/v1/identidad/google/canjear", {
      verifier: "google:lucia@example.test",
      challenge,
    });
    expect(res.status).toBe(200);
    const session = SessionSchema.parse(await res.json());
    expect(session.isNewUser).toBe(true);
    expect(ctx.published).toHaveLength(1);
  });

  it("Google sin claim de nombre: el perfil sale como Viajero y nada se toma del correo", async () => {
    const ctx = setup();
    const { challenge } = await (await startGoogle(ctx)).json<{ challenge: string }>();
    const res = await ctx.post("/v1/identidad/google/canjear", {
      verifier: "google:lucia@example.test",
      challenge,
    });
    const session = SessionSchema.parse(await res.json());
    expect(ctx.published[0]).toMatchObject({ name: "" });
    const me = await ctx.call("GET", "/v1/perfil/yo", {
      headers: { authorization: `Bearer ${session.accessToken}` },
    });
    const profile = await me.json<{ name: string; username: string }>();
    expect(profile.name).toBe("Viajero");
    expect(profile.username).toBe("viajero");
  });

  it("canjear con un challenge desconocido da 401 y con conflicto de correo, 409", async () => {
    const ctx = setup();
    const bad = await ctx.post("/v1/identidad/google/canjear", {
      verifier: "google:lucia@example.test",
      challenge: "no-existe",
    });
    expect(bad.status).toBe(401);

    // Correo con contraseña sin verificar: Google no se enlaza.
    await ctx.post("/v1/identidad/registro", {
      name: "Ana",
      email: EMAIL,
      password: PASSWORD,
      acceptedDocuments: DOCS,
    });
    const { challenge } = await (await startGoogle(ctx)).json<{ challenge: string }>();
    const conflict = await ctx.post("/v1/identidad/google/canjear", {
      verifier: `google:${EMAIL}`,
      challenge,
    });
    expect(conflict.status).toBe(409);
    expect(await errorCode(conflict)).toBe("GOOGLE_EMAIL_CONFLICT");
  });

  it("con Google conectado y contraseña, desconectar Google da 204", async () => {
    const ctx = setup();
    const session = await ctx.signUp();
    // Enlaza Google al mismo correo (verificado).
    const { challenge } = await (await startGoogle(ctx)).json<{ challenge: string }>();
    await ctx.post("/v1/identidad/google/canjear", { verifier: `google:${EMAIL}`, challenge });
    const res = await ctx.call("DELETE", "/v1/identidad/cuentas/google", {
      headers: ctx.bearer(session.accessToken),
    });
    expect(res.status).toBe(204);
  });
});

describe("las respuestas de error nunca contienen el correo enviado", () => {
  it("recorre los errores principales", async () => {
    const ctx = setup();
    await ctx.signUp("conocido@example.test");
    const secret = "secreto.unico@example.test";
    const responses: Response[] = [];
    responses.push(
      await ctx.post("/v1/identidad/entrar", { email: secret, password: "mala-clave-1" }),
    );
    responses.push(await ctx.post("/v1/identidad/verificar", { email: secret, code: "000000" }));
    responses.push(
      await ctx.post("/v1/identidad/nueva-clave", {
        email: secret,
        code: "000000",
        password: "clave-nueva-2",
      }),
    );
    responses.push(
      await ctx.post("/v1/identidad/registro", {
        name: "A",
        email: secret,
        password: "corta",
        acceptedDocuments: [],
      }),
    );
    ctx.auth.outage(true);
    responses.push(await ctx.post("/v1/identidad/entrar", { email: secret, password: PASSWORD }));
    responses.push(
      await ctx.post("/v1/identidad/registro", {
        name: "A",
        email: secret,
        password: PASSWORD,
        acceptedDocuments: DOCS,
      }),
    );
    ctx.auth.outage(false);
    for (let i = 0; i < 6; i++) {
      responses.push(
        await ctx.post("/v1/identidad/entrar", { email: secret, password: "mala-clave-1" }),
      );
    }
    expect(responses.some((r) => r.status === 429)).toBe(true);
    for (const res of responses) {
      expect(await res.text()).not.toContain(secret);
    }
  });
});
