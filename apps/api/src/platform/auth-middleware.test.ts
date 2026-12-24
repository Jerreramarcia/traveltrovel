import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import {
  authenticatedUser,
  optionalUser,
  requireAuth,
  type AuthenticatedUser,
} from "./auth-middleware.js";
import { onError } from "./errors.js";

const USER: AuthenticatedUser = { authId: "u1", email: "a@example.test", emailVerified: true };

function appWith(verify: (token: string) => Promise<AuthenticatedUser | null>) {
  const app = new Hono();
  app.onError(onError({ errorReporter: { capture() {} }, logger: { info() {}, error() {} } }));
  app.use("/v1/perfil/yo", requireAuth(verify));
  app.get("/v1/perfil/yo", (c) => c.json({ authId: authenticatedUser(c).authId }));
  return app;
}

const unauthenticated = { error: { code: "UNAUTHENTICATED", message: "No autenticado" } };

describe("requireAuth", () => {
  it("sin cabecera Authorization responde 401 UNAUTHENTICATED sin detalle", async () => {
    const res = await appWith(() => Promise.resolve(USER)).request("/v1/perfil/yo");
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual(unauthenticated);
  });

  it("con un esquema que no es Bearer responde 401", async () => {
    const res = await appWith(() => Promise.resolve(USER)).request("/v1/perfil/yo", {
      headers: { Authorization: "Basic abc" },
    });
    expect(res.status).toBe(401);
  });

  it("con un token que el verificador rechaza (basura o caducado) responde 401", async () => {
    const res = await appWith(() => Promise.resolve(null)).request("/v1/perfil/yo", {
      headers: { Authorization: "Bearer basura" },
    });
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual(unauthenticated);
  });

  it("si el verificador lanza (JWKS caído) responde 401, nunca 500", async () => {
    const res = await appWith(() => Promise.reject(new Error("jwks caído"))).request(
      "/v1/perfil/yo",
      { headers: { Authorization: "Bearer abc" } },
    );
    expect(res.status).toBe(401);
    expect(JSON.stringify(await res.json())).not.toContain("jwks");
  });

  it("con un token válido deja el usuario en el contexto", async () => {
    const seen: string[] = [];
    const res = await appWith((token) => {
      seen.push(token);
      return Promise.resolve(USER);
    }).request("/v1/perfil/yo", { headers: { Authorization: "bearer tok.en" } });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ authId: "u1" });
    expect(seen).toEqual(["tok.en"]);
  });
});

describe("optionalUser", () => {
  const who = async (
    verify: (token: string) => Promise<AuthenticatedUser | null>,
    headers: Record<string, string> = {},
  ) => {
    const app = new Hono();
    app.get("/", async (c) => c.json({ user: (await optionalUser(verify, c))?.authId ?? null }));
    return (await app.request("/", { headers })).json();
  };

  it("da la persona si el token es válido y null en cualquier otro caso", async () => {
    const bearer = { Authorization: "Bearer bueno" };
    expect(await who(() => Promise.resolve(USER), bearer)).toEqual({ user: "u1" });
    expect(await who(() => Promise.resolve(USER))).toEqual({ user: null });
    expect(await who(() => Promise.resolve(USER), { Authorization: "Basic abc" })).toEqual({
      user: null,
    });
    expect(await who(() => Promise.resolve(null), bearer)).toEqual({ user: null });
    expect(await who(() => Promise.reject(new Error("JWKS caído")), bearer)).toEqual({
      user: null,
    });
  });
});
