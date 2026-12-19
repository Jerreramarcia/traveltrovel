import { describe, expect, it } from "vitest";
import { runAuthProviderContract } from "../application/auth-provider.contract.js";
import { InMemoryAuthProvider } from "./in-memory-auth-provider.js";

let current = new InMemoryAuthProvider();

runAuthProviderContract(
  "memoria",
  () => {
    current = new InMemoryAuthProvider();
    return current;
  },
  {
    readCode: (email) => Promise.resolve(current.readCode(email)),
    expireCodes: () => {
      current.expireCodes();
      return Promise.resolve();
    },
    markVerified: (email) => {
      current.markVerified(email);
      return Promise.resolve();
    },
  },
);

describe("InMemoryAuthProvider: Google simulado", () => {
  const google = async (auth: InMemoryAuthProvider, email: string) => {
    const started = await auth.startGoogle("https://api.test/vuelta");
    if (!started.ok) throw new Error("startGoogle falló");
    return auth.exchangeGoogle(`google:${email}`, started.value.challenge);
  };

  it("usuario nuevo con Google: isNewUser y solo método google", async () => {
    const auth = new InMemoryAuthProvider();
    const s = await google(auth, "g@example.test");
    expect(s.ok && s.value.isNewUser).toBe(true);
    if (!s.ok) return;
    expect(await auth.listLoginMethods(s.value.authId)).toEqual({ ok: true, value: ["google"] });
    const r = await auth.unlinkGoogle(s.value.authId);
    expect(!r.ok && r.error.code).toBe("LAST_LOGIN_METHOD");
  });

  it("el challenge solo sirve una vez", async () => {
    const auth = new InMemoryAuthProvider();
    const started = await auth.startGoogle("https://api.test/vuelta");
    if (!started.ok) throw new Error("startGoogle falló");
    await auth.exchangeGoogle("google:g@example.test", started.value.challenge);
    const again = await auth.exchangeGoogle("google:g@example.test", started.value.challenge);
    expect(!again.ok && again.error.code).toBe("UNAUTHENTICATED");
  });

  it("enlaza con una cuenta verificada y permite desenlazar", async () => {
    const auth = new InMemoryAuthProvider();
    await auth.register({ name: "Ana", email: "a@example.test", password: "clave-segura-1" });
    auth.markVerified("a@example.test");
    const s = await google(auth, "a@example.test");
    expect(s.ok && s.value.isNewUser).toBe(false);
    if (!s.ok) return;
    expect(await auth.listLoginMethods(s.value.authId)).toEqual({
      ok: true,
      value: ["password", "google"],
    });
    expect((await auth.unlinkGoogle(s.value.authId)).ok).toBe(true);
  });

  it("cuenta con contraseña sin verificar: GOOGLE_EMAIL_CONFLICT", async () => {
    const auth = new InMemoryAuthProvider();
    await auth.register({ name: "Ana", email: "a@example.test", password: "clave-segura-1" });
    const s = await google(auth, "a@example.test");
    expect(!s.ok && s.error.code).toBe("GOOGLE_EMAIL_CONFLICT");
  });
});

describe("InMemoryAuthProvider: caída del proveedor", () => {
  it("outage(true) hace fallar todo con AUTH_PROVIDER_UNAVAILABLE", async () => {
    const auth = new InMemoryAuthProvider();
    auth.outage(true);
    const r = await auth.signIn("a@example.test", "x");
    expect(!r.ok && r.error.code).toBe("AUTH_PROVIDER_UNAVAILABLE");
    auth.outage(false);
    const r2 = await auth.signIn("a@example.test", "x");
    expect(!r2.ok && r2.error.code).toBe("INVALID_CREDENTIALS");
  });

  it("emite tokens mem.<authId>.<n>", async () => {
    const auth = new InMemoryAuthProvider();
    await auth.register({ name: "Ana", email: "a@example.test", password: "clave-segura-1" });
    const s = await auth.signIn("a@example.test", "clave-segura-1");
    expect(s.ok && s.value.accessToken).toMatch(/^mem\.[^.]+\.\d+$/);
  });
});
