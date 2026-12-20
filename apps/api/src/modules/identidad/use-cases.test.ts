import { createEventBus } from "../../platform/events.js";
import type { DomainEvent } from "@app/shared";
import { describe, expect, it } from "vitest";
import { InMemoryAuthProvider } from "./infrastructure/in-memory-auth-provider.js";
import type { ProviderSession } from "./application/auth-provider.js";
import type { AccountRegistered } from "./domain/events.js";
import {
  changePassword,
  exchangeGoogle,
  refreshSession,
  registerAccount,
  requestPasswordReset,
  resetPassword,
  signIn,
  signOut,
  sendVerificationCode,
  startGoogle,
  verifyEmail,
} from "./application/use-cases.js";

const DOCS = ["terminos-uso@2026-12-19", "privacidad@2026-12-19", "mayoria-edad@2026-12-19"];

function setup() {
  const auth = new InMemoryAuthProvider();
  const bus = createEventBus();
  const published: DomainEvent[] = [];
  bus.subscribe<AccountRegistered>("identidad.AccountRegistered", (e) => {
    published.push(e);
    return Promise.resolve();
  });
  return {
    deps: { auth, events: bus, now: () => new Date("2026-12-19T10:00:00Z") },
    auth,
    published,
  };
}

describe("registerAccount", () => {
  it("publica AccountRegistered con los documentos", async () => {
    const { deps, published } = setup();
    const r = await registerAccount(deps, {
      name: "Ana",
      email: "a@example.test",
      password: "clave-segura-1",
      acceptedDocuments: DOCS,
    });
    expect(r.ok).toBe(true);
    expect(published).toHaveLength(1);
    expect(published[0]).toMatchObject({
      type: "identidad.AccountRegistered",
      name: "Ana",
      email: "a@example.test",
      acceptedDocuments: DOCS,
      occurredAt: new Date("2026-12-19T10:00:00Z"),
    });
  });

  it("con el proveedor caído: AUTH_PROVIDER_UNAVAILABLE y no publica", async () => {
    const { deps, auth, published } = setup();
    auth.outage(true);
    const r = await registerAccount(deps, {
      name: "Ana",
      email: "a@example.test",
      password: "clave-segura-1",
      acceptedDocuments: DOCS,
    });
    expect(!r.ok && r.error.code).toBe("AUTH_PROVIDER_UNAVAILABLE");
    expect(published).toHaveLength(0);
  });

  it("contraseña débil: WEAK_PASSWORD y no publica", async () => {
    const { deps, published } = setup();
    const r = await registerAccount(deps, {
      name: "Ana",
      email: "a@example.test",
      password: "corta",
      acceptedDocuments: DOCS,
    });
    expect(!r.ok && r.error.code).toBe("WEAK_PASSWORD");
    expect(published).toHaveLength(0);
  });
});

describe("sesión y contraseña", () => {
  it("registro, verificación, entrada, renovación y salida", async () => {
    const { deps } = setup();
    await registerAccount(deps, {
      name: "Ana",
      email: "a@example.test",
      password: "clave-segura-1",
      acceptedDocuments: DOCS,
    });
    const verified = await verifyEmail(deps, "a@example.test", "123456");
    expect(verified.ok && verified.value.emailVerified).toBe(true);
    const session = await signIn(deps, "a@example.test", "clave-segura-1");
    if (!session.ok) throw new Error("signIn falló");
    expect((await refreshSession(deps, session.value.refreshToken)).ok).toBe(true);
    await signOut(deps, session.value.refreshToken);
    expect((await refreshSession(deps, session.value.refreshToken)).ok).toBe(false);
  });

  it("recuperar y cambiar la contraseña", async () => {
    const { deps } = setup();
    await registerAccount(deps, {
      name: "Ana",
      email: "a@example.test",
      password: "clave-segura-1",
      acceptedDocuments: DOCS,
    });
    expect((await requestPasswordReset(deps, "a@example.test")).ok).toBe(true);
    expect((await resetPassword(deps, "a@example.test", "123456", "nueva-clave-2")).ok).toBe(true);
    const session = await signIn(deps, "a@example.test", "nueva-clave-2");
    if (!session.ok) throw new Error("signIn falló");
    const weak = await changePassword(
      deps,
      session.value.refreshToken,
      session.value.authId,
      "nueva-clave-2",
      "corta",
    );
    expect(!weak.ok && weak.error.code).toBe("WEAK_PASSWORD");
    const changed = await changePassword(
      deps,
      session.value.refreshToken,
      session.value.authId,
      "nueva-clave-2",
      "otra-clave-3",
    );
    expect(changed.ok).toBe(true);
  });
});

describe("changePassword y dueño de la sesión", () => {
  async function twoUsers() {
    const { deps, auth } = setup();
    const sessions: ProviderSession[] = [];
    for (const email of ["a@example.test", "b@example.test"]) {
      await registerAccount(deps, {
        name: "X",
        email,
        password: "clave-segura-1",
        acceptedDocuments: DOCS,
      });
      const verified = await verifyEmail(deps, email, auth.readCode(email));
      if (!verified.ok) throw new Error("verify falló");
      sessions.push(verified.value);
    }
    const [a, b] = sessions;
    if (!a || !b) throw new Error("faltan sesiones");
    return { deps, a, b };
  }

  it("si la sesión es de otra cuenta, UNAUTHENTICATED y la contraseña no cambia", async () => {
    const { deps, a, b } = await twoUsers();
    const r = await changePassword(
      deps,
      b.refreshToken,
      a.authId,
      "clave-segura-1",
      "otra-clave-3",
    );
    expect(!r.ok && r.error.code).toBe("UNAUTHENTICATED");
    // La de B sigue valiendo.
    expect((await signIn(deps, "b@example.test", "clave-segura-1")).ok).toBe(true);
  });

  it("con una sesión que no vale, UNAUTHENTICATED", async () => {
    const { deps, a } = await twoUsers();
    const r = await changePassword(deps, "basura", a.authId, "clave-segura-1", "otra-clave-3");
    expect(!r.ok && r.error.code).toBe("UNAUTHENTICATED");
  });

  it("si es de la misma cuenta, cambia la contraseña", async () => {
    const { deps, a } = await twoUsers();
    const r = await changePassword(
      deps,
      a.refreshToken,
      a.authId,
      "clave-segura-1",
      "otra-clave-3",
    );
    expect(r.ok).toBe(true);
  });
});

describe("Google", () => {
  it("usuario nuevo publica AccountRegistered sin documentos", async () => {
    const { deps, published } = setup();
    const started = await startGoogle(deps, "https://api.test/vuelta");
    if (!started.ok) throw new Error("startGoogle falló");
    const s = await exchangeGoogle(deps, "google:nuevo@example.test", started.value.challenge);
    expect(s.ok && s.value.isNewUser).toBe(true);
    expect(published).toHaveLength(1);
    expect(published[0]).toMatchObject({
      type: "identidad.AccountRegistered",
      email: "nuevo@example.test",
      acceptedDocuments: [],
    });
  });

  it("usuario existente no publica nada", async () => {
    const { deps, published } = setup();
    for (let i = 0; i < 2; i++) {
      const started = await startGoogle(deps, "https://api.test/vuelta");
      if (!started.ok) throw new Error("startGoogle falló");
      await exchangeGoogle(deps, "google:g@example.test", started.value.challenge);
    }
    expect(published).toHaveLength(1);
  });
});

describe("registerAccount con correo existente", () => {
  it("la segunda alta devuelve ok y no publica nada", async () => {
    const { deps, published } = setup();
    const input = {
      name: "Ana",
      email: "a@example.test",
      password: "clave-segura-1",
      acceptedDocuments: DOCS,
    };
    expect((await registerAccount(deps, input)).ok).toBe(true);
    expect((await registerAccount(deps, input)).ok).toBe(true);
    expect(published).toHaveLength(1);
  });
});

describe("sendVerificationCode", () => {
  it("emite un código nuevo para un correo con cuenta", async () => {
    const { deps, auth } = setup();
    await registerAccount(deps, {
      name: "Ana",
      email: "a@example.test",
      password: "clave-segura-1",
      acceptedDocuments: DOCS,
    });
    auth.expireCodes();
    expect((await sendVerificationCode(deps, "a@example.test")).ok).toBe(true);
    const verified = await verifyEmail(deps, "a@example.test", auth.readCode("a@example.test"));
    expect(verified.ok).toBe(true);
  });

  it("responde ok también si el correo no existe, sin emitir nada", async () => {
    const { deps, auth } = setup();
    const r = await sendVerificationCode(deps, "nadie@example.test");
    expect(r).toEqual({ ok: true, value: undefined });
    expect(() => auth.readCode("nadie@example.test")).toThrow();
  });

  it("propaga la caída del proveedor", async () => {
    const { deps, auth } = setup();
    auth.outage(true);
    const r = await sendVerificationCode(deps, "a@example.test");
    expect(r.ok).toBe(false);
  });
});
