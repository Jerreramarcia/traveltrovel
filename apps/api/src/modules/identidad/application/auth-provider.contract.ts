import { describe, expect, it } from "vitest";
import type { AuthProvider } from "./auth-provider.js";

export type AuthContractHelpers = {
  /** Lee el último código enviado. Neon lo guarda cifrado (ADR 0003): ahí no existe. */
  readCode?(email: string): Promise<string>;
  /** Hace caducar los códigos pendientes. Solo el adaptador en memoria lo tiene. */
  expireCodes?(): Promise<void>;
  markVerified(email: string): Promise<void>;
};

const PASSWORD = "clave-segura-1";
let counter = 0;
const uniqueEmail = () => `persona${String(Date.now())}x${String(counter++)}@example.test`;

/** Batería que debe pasar todo adaptador de AuthProvider. */
export function runAuthProviderContract(
  name: string,
  makeProvider: () => AuthProvider | Promise<AuthProvider>,
  helpers: AuthContractHelpers,
): void {
  describe(`AuthProvider (${name})`, () => {
    const needsCode = !helpers.readCode;
    const needsExpire = !helpers.readCode || !helpers.expireCodes;
    if (needsCode) {
      console.warn(`[contrato AuthProvider/${name}] casos 1, 3 y 7 omitidos: falta readCode.`);
    } else if (needsExpire) {
      console.warn(`[contrato AuthProvider/${name}] caso 3 omitido: falta expireCodes.`);
    }

    const register = async (email = uniqueEmail()) => {
      const auth = await makeProvider();
      const r = await auth.register({ name: "Ana", email, password: PASSWORD });
      expect(r.ok).toBe(true);
      return { auth, email };
    };
    const code = async (email: string) =>
      (helpers.readCode as (e: string) => Promise<string>)(email);

    it.skipIf(needsCode)("1. registro y verificación con el código correcto", async () => {
      const { auth, email } = await register();
      const session = await auth.verifyEmail(email, await code(email));
      expect(session.ok && session.value.emailVerified).toBe(true);
    });

    it("2. código equivocado: INVALID_CODE", async () => {
      const { auth, email } = await register();
      const r = await auth.verifyEmail(email, "000000");
      expect(!r.ok && r.error.code).toBe("INVALID_CODE");
    });

    it.skipIf(needsExpire)("3. código caducado: EXPIRED_CODE", async () => {
      const { auth, email } = await register();
      const real = await code(email);
      await (helpers.expireCodes as () => Promise<void>)();
      const r = await auth.verifyEmail(email, real);
      expect(!r.ok && r.error.code).toBe("EXPIRED_CODE");
    });

    it("4. contraseña mala: INVALID_CREDENTIALS", async () => {
      const { auth, email } = await register();
      await helpers.markVerified(email);
      const r = await auth.signIn(email, "otra-clave-9");
      expect(!r.ok && r.error.code).toBe("INVALID_CREDENTIALS");
    });

    it("5. registrar dos veces el mismo correo: respuestas indistinguibles", async () => {
      const email = uniqueEmail();
      const auth = await makeProvider();
      const input = { name: "Ana", email, password: PASSWORD };
      const first = await auth.register(input);
      const second = await auth.register(input);
      expect(first.ok).toBe(true);
      expect(second.ok).toBe(true);
      if (first.ok && second.ok) {
        expect(Object.keys(second.value)).toEqual(Object.keys(first.value));
        expect(typeof second.value.authId).toBe("string");
      }
    });

    it("6. requestPasswordReset con correo inexistente: ok", async () => {
      const auth = await makeProvider();
      const r = await auth.requestPasswordReset(uniqueEmail());
      expect(r.ok).toBe(true);
    });

    it.skipIf(needsCode)(
      "7. reset con código: entra con la nueva y falla con la vieja",
      async () => {
        const { auth, email } = await register();
        await helpers.markVerified(email);
        expect((await auth.requestPasswordReset(email)).ok).toBe(true);
        const reset = await auth.resetPassword(email, await code(email), "nueva-clave-2");
        expect(reset.ok).toBe(true);
        expect((await auth.signIn(email, "nueva-clave-2")).ok).toBe(true);
        const old = await auth.signIn(email, PASSWORD);
        expect(!old.ok && old.error.code).toBe("INVALID_CREDENTIALS");
      },
    );

    it("8. changePassword: el refreshToken de otra sesión deja de renovar", async () => {
      const { auth, email } = await register();
      await helpers.markVerified(email);
      const a = await auth.signIn(email, PASSWORD);
      const b = await auth.signIn(email, PASSWORD);
      if (!a.ok || !b.ok) throw new Error("signIn falló");
      const changed = await auth.changePassword(a.value.refreshToken, PASSWORD, "nueva-clave-2");
      expect(changed.ok).toBe(true);
      const other = await auth.refresh(b.value.refreshToken);
      expect(!other.ok && other.error.code).toBe("UNAUTHENTICATED");
      const old = await auth.refresh(a.value.refreshToken);
      expect(!old.ok && old.error.code).toBe("UNAUTHENTICATED");
      if (changed.ok) expect((await auth.refresh(changed.value.refreshToken)).ok).toBe(true);
    });

    it("9. refresh con token inválido: UNAUTHENTICATED", async () => {
      const auth = await makeProvider();
      const r = await auth.refresh("no-es-un-token");
      expect(!r.ok && r.error.code).toBe("UNAUTHENTICATED");
    });

    it("10. verifyAccessToken de un token emitido: authId y email", async () => {
      const { auth, email } = await register();
      await helpers.markVerified(email);
      const session = await auth.signIn(email, PASSWORD);
      if (!session.ok) throw new Error("signIn falló");
      const verified = await auth.verifyAccessToken(session.value.accessToken);
      expect(verified.ok && verified.value.authId).toBe(session.value.authId);
      expect(verified.ok && verified.value.email).toBe(email);
    });

    it("11. unlinkGoogle sin Google: LAST_LOGIN_METHOD", async () => {
      const { auth, email } = await register();
      await helpers.markVerified(email);
      const session = await auth.signIn(email, PASSWORD);
      if (!session.ok) throw new Error("signIn falló");
      const r = await auth.unlinkGoogle(session.value.authId);
      expect(!r.ok && r.error.code).toBe("LAST_LOGIN_METHOD");
    });

    it("12. deleteIdentity: entrar después falla con INVALID_CREDENTIALS", async () => {
      const { auth, email } = await register();
      await helpers.markVerified(email);
      const session = await auth.signIn(email, PASSWORD);
      if (!session.ok) throw new Error("signIn falló");
      expect((await auth.deleteIdentity(session.value.authId)).ok).toBe(true);
      const r = await auth.signIn(email, PASSWORD);
      expect(!r.ok && r.error.code).toBe("INVALID_CREDENTIALS");
    });
  });
}
