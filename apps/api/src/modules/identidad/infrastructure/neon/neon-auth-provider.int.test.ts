import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { runAuthProviderContract } from "../../testing.js";
import { NeonAuthProvider } from "./neon-auth-provider.js";
import {
  CI_ORIGIN,
  ciEmail,
  createCiAuthHelpers,
  readCiAuthEnv,
  retryingFetch,
} from "./neon-test-helpers.js";

const env = readCiAuthEnv(process.env);

if (!env) {
  // Directo a stderr: vitest descarta los console.* de un archivo en el que todo se salta.
  process.stderr.write(
    "\n[NeonAuthProvider] contrato contra ci-auth OMITIDO: faltan NEON_AUTH_URL_CI, " +
      "NEON_AUTH_JWKS_URL_CI o DATABASE_URL_CI_AUTH.\n",
  );
  describe.skip("NeonAuthProvider contra ci-auth", () => {
    it("necesita NEON_AUTH_URL_CI, NEON_AUTH_JWKS_URL_CI y DATABASE_URL_CI_AUTH", () => {});
  });
} else {
  const ci = env;
  // Los 429 de Neon se esperan y reintentan (retryingFetch): cada caso puede tardar decenas de segundos.
  vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });
  const helpers = createCiAuthHelpers(ci);
  let admin: { id: string; email: string; password: string } | undefined;
  /** Correos creados en el caso en curso; se borran en `afterEach`. */
  const created: string[] = [];

  const makeProvider = () => {
    if (!admin) throw new Error("beforeAll no creó la cuenta de servicio");
    return new NeonAuthProvider({
      authUrl: ci.authUrl,
      jwksUrl: ci.jwksUrl,
      origin: CI_ORIGIN,
      admin: { email: admin.email, password: admin.password },
      fetch: retryingFetch,
    });
  };
  const newEmail = () => {
    const email = ciEmail();
    created.push(email);
    return email;
  };

  beforeAll(async () => {
    admin = await helpers.createAdmin();
  });

  afterEach(async () => {
    const emails = created.splice(0);
    const auth = makeProvider();
    for (const email of emails) {
      const id = await helpers.findUserId(email);
      if (id) await auth.deleteIdentity(id);
    }
    // Red de seguridad: lo que el adaptador no haya borrado se borra por SQL.
    await helpers.deleteByEmail(emails);
  });

  afterAll(async () => {
    try {
      if (admin) await helpers.deleteByEmail([admin.email]);
    } finally {
      await helpers.close();
    }
  });

  runAuthProviderContract("neon", makeProvider, {
    markVerified: (email) => helpers.markVerified(email),
    newEmail,
  });

  describe("NeonAuthProvider: específico de Neon", () => {
    const PASSWORD = "clave-segura-1";
    const signedIn = async () => {
      const auth = makeProvider();
      const email = newEmail();
      expect((await auth.register({ name: "Ana", email, password: PASSWORD })).ok).toBe(true);
      const session = await auth.signIn(email, PASSWORD);
      if (!session.ok) throw new Error(`signIn falló: ${session.error.code}`);
      return { auth, email, session: session.value };
    };

    it("el token de acceso trae el nombre y caduca en unos 15 minutos", async () => {
      const { auth, session } = await signedIn();
      const verified = await auth.verifyAccessToken(session.accessToken);
      expect(verified.ok && verified.value.name).toBe("Ana");
      const ttl = session.accessTokenExpiresAt.getTime() - Date.now();
      expect(ttl).toBeGreaterThan(14 * 60_000);
      expect(ttl).toBeLessThanOrEqual(15 * 60_000);
    });

    it("listLoginMethods de una cuenta con contraseña: solo password", async () => {
      const { auth, session } = await signedIn();
      expect(await auth.listLoginMethods(session.authId)).toEqual({
        ok: true,
        value: ["password"],
      });
    });

    it("signOut: el refreshToken deja de renovar", async () => {
      const { auth, session } = await signedIn();
      expect((await auth.signOut(session.refreshToken)).ok).toBe(true);
      const r = await auth.refresh(session.refreshToken);
      expect(!r.ok && r.error.code).toBe("UNAUTHENTICATED");
    });

    it("startGoogle devuelve la URL de Neon y el challenge; un verificador falso no canjea", async () => {
      const auth = makeProvider();
      const started = await auth.startGoogle(`${CI_ORIGIN}/v1/identidad/google/vuelta`);
      if (!started.ok) throw new Error(`startGoogle falló: ${started.error.code}`);
      expect(started.value.redirectUrl.startsWith(`${ci.authUrl}/sign-in/social/init`)).toBe(true);
      expect(started.value.challenge).toContain("session_challenge=");
      const r = await auth.exchangeGoogle("verificador-falso", started.value.challenge);
      expect(!r.ok && r.error.code).toBe("UNAUTHENTICATED");
    });
  });
}
