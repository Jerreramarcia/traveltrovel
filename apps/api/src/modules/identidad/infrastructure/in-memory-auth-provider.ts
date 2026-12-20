import { err, ok, type Result } from "@app/shared";
import { authError, type AuthError } from "../application/auth-error.js";
import type {
  AuthProvider,
  LoginMethod,
  RegisterOutcome,
  ProviderSession,
  VerifiedAccessToken,
} from "../application/auth-provider.js";
import { isValidPassword } from "../domain/password-rules.js";

const CODE = "123456";
const CODE_TTL_MS = 5 * 60 * 1000;
const ACCESS_TTL_MS = 15 * 60 * 1000;

type User = {
  authId: string;
  name: string;
  email: string;
  /** null si solo entra con Google. */
  password: string | null;
  verified: boolean;
  google: boolean;
};
type PendingCode = { expiresAt: number; expired: boolean };

/**
 * Adaptador en memoria del puerto, para tests (no habla con ningún proveedor).
 *
 * - El código de verificación y de reset es siempre `"123456"`; caduca a los 5 min.
 * - Tokens con la forma `mem.<authId>.<n>`.
 * - Google simulado: `startGoogle` devuelve un challenge de un solo uso, y
 *   `exchangeGoogle("google:<correo>", challenge)` crea o enlaza al usuario de ese
 *   correo. Si el correo ya tenía contraseña, solo se enlaza si estaba verificado
 *   (si no, `GOOGLE_EMAIL_CONFLICT`). Un verificador sin el prefijo `google:` es `INVALID_CODE`.
 * - Ayudas solo para tests: `readCode`, `expireCodes`, `markVerified` y `outage`.
 */
export class InMemoryAuthProvider implements AuthProvider {
  private users = new Map<string, User>();
  private codes = new Map<string, PendingCode>();
  /** refreshToken -> authId */
  private sessions = new Map<string, string>();
  /** accessToken -> { authId, expiresAt } */
  private accessTokens = new Map<string, { authId: string; expiresAt: number }>();
  private challenges = new Set<string>();
  private down = false;
  private seq = 0;

  constructor(private readonly now: () => Date = () => new Date()) {}

  // --- ayudas para tests ---

  outage(on: boolean): void {
    this.down = on;
  }

  /** Hace caducar todos los códigos pendientes. */
  expireCodes(): void {
    for (const pending of this.codes.values()) pending.expired = true;
  }

  /** Código pendiente del correo (siempre el mismo); falla si no hay ninguno. */
  readCode(email: string): string {
    if (!this.codes.has(email.toLowerCase())) throw new Error("no hay código pendiente");
    return CODE;
  }

  markVerified(email: string): void {
    const user = this.byEmail(email);
    if (user) user.verified = true;
  }

  // --- puerto ---

  register(input: {
    name: string;
    email: string;
    password: string;
  }): Promise<Result<RegisterOutcome, AuthError>> {
    return this.guard<RegisterOutcome>(() => {
      if (!isValidPassword(input.password)) return err(authError("WEAK_PASSWORD"));
      if (this.byEmail(input.email)) {
        // No revela la existencia: el caso de uso responde igual que en un alta nueva.
        return ok({ status: "exists" as const });
      }
      const authId = this.nextId("user");
      this.users.set(authId, {
        authId,
        name: input.name,
        email: input.email,
        password: input.password,
        verified: false,
        google: false,
      });
      this.issueCode(input.email);
      return ok({ status: "created" as const, authId });
    });
  }

  sendVerificationCode(email: string) {
    return this.guard(() => {
      if (this.byEmail(email)) this.issueCode(email);
      return ok(undefined);
    });
  }

  verifyEmail(email: string, code: string) {
    return this.guard(() => {
      const user = this.byEmail(email);
      const checked = this.checkCode(email, code);
      if (!checked.ok) return checked;
      if (!user) return err(authError("INVALID_CODE"));
      user.verified = true;
      this.codes.delete(email.toLowerCase());
      return ok(this.openSession(user, false));
    });
  }

  signIn(email: string, password: string) {
    return this.guard(() => {
      const user = this.byEmail(email);
      if (!user || user.password === null || user.password !== password) {
        return err(authError("INVALID_CREDENTIALS"));
      }
      return ok(this.openSession(user, false));
    });
  }

  refresh(refreshToken: string) {
    return this.guard(() => {
      const user = this.userOfSession(refreshToken);
      if (!user) return err(authError("UNAUTHENTICATED"));
      return ok(this.issueAccess(user, refreshToken, false));
    });
  }

  signOut(refreshToken: string) {
    return this.guard(() => {
      this.sessions.delete(refreshToken);
      return ok(undefined);
    });
  }

  requestPasswordReset(email: string) {
    return this.guard(() => {
      if (this.byEmail(email)) this.issueCode(email);
      return ok(undefined);
    });
  }

  resetPassword(email: string, code: string, newPassword: string) {
    return this.guard(() => {
      const user = this.byEmail(email);
      const checked = this.checkCode(email, code);
      if (!checked.ok) return checked;
      if (!user) return err(authError("INVALID_CODE"));
      if (!isValidPassword(newPassword)) return err(authError("WEAK_PASSWORD"));
      user.password = newPassword;
      this.codes.delete(email.toLowerCase());
      this.revokeSessions(user.authId);
      return ok(undefined);
    });
  }

  changePassword(refreshToken: string, current: string, next: string) {
    return this.guard(() => {
      const user = this.userOfSession(refreshToken);
      if (!user) return err(authError("UNAUTHENTICATED"));
      if (user.password === null || user.password !== current) {
        return err(authError("INVALID_CREDENTIALS"));
      }
      if (!isValidPassword(next)) return err(authError("WEAK_PASSWORD"));
      user.password = next;
      this.revokeSessions(user.authId);
      return ok(this.openSession(user, false));
    });
  }

  listLoginMethods(authId: string) {
    return this.guard(() => {
      const user = this.users.get(authId);
      if (!user) return err(authError("UNAUTHENTICATED"));
      const methods: LoginMethod[] = [];
      if (user.password !== null) methods.push("password");
      if (user.google) methods.push("google");
      return ok(methods);
    });
  }

  unlinkGoogle(authId: string) {
    return this.guard(() => {
      const user = this.users.get(authId);
      if (!user) return err(authError("UNAUTHENTICATED"));
      if (!user.google || user.password === null) return err(authError("LAST_LOGIN_METHOD"));
      user.google = false;
      return ok(undefined);
    });
  }

  startGoogle(callbackUrl: string) {
    return this.guard(() => {
      const challenge = `challenge-${String(++this.seq)}`;
      this.challenges.add(challenge);
      return ok({
        redirectUrl: `https://google.test/auth?callback=${encodeURIComponent(callbackUrl)}`,
        challenge,
      });
    });
  }

  exchangeGoogle(verifier: string, challenge: string) {
    return this.guard(() => {
      if (!this.challenges.delete(challenge)) return err(authError("UNAUTHENTICATED"));
      if (!verifier.startsWith("google:")) return err(authError("INVALID_CODE"));
      const email = verifier.slice("google:".length);
      const existing = this.byEmail(email);
      if (existing) {
        if (existing.password !== null && !existing.verified) {
          return err(authError("GOOGLE_EMAIL_CONFLICT"));
        }
        existing.google = true;
        existing.verified = true;
        return ok(this.openSession(existing, false));
      }
      const authId = this.nextId("user");
      const user: User = {
        authId,
        // Google sin «name»: nada se deriva del correo (R-T7d); `ensureProfile` pone «Viajero».
        name: "",
        email,
        password: null,
        verified: true,
        google: true,
      };
      this.users.set(authId, user);
      return ok(this.openSession(user, true));
    });
  }

  verifyAccessToken(token: string) {
    return this.guard((): Result<VerifiedAccessToken, AuthError> => {
      const entry = this.accessTokens.get(token);
      const user = entry ? this.users.get(entry.authId) : undefined;
      if (!entry || !user || entry.expiresAt <= this.now().getTime()) {
        return err(authError("UNAUTHENTICATED"));
      }
      return ok({
        authId: user.authId,
        email: user.email,
        emailVerified: user.verified,
        name: user.name,
      });
    });
  }

  deleteIdentity(authId: string) {
    return this.guard(() => {
      const user = this.users.get(authId);
      if (user) {
        this.users.delete(authId);
        this.codes.delete(user.email.toLowerCase());
        this.revokeSessions(authId);
      }
      return ok(undefined);
    });
  }

  // --- internos ---

  /** Aplica la caída simulada; las funciones internas son síncronas. */
  private guard<T>(run: () => Result<T, AuthError>): Promise<Result<T, AuthError>> {
    if (this.down) return Promise.resolve(err(authError("AUTH_PROVIDER_UNAVAILABLE")));
    return Promise.resolve(run());
  }

  private nextId(prefix: string): string {
    return `${prefix}-${String(++this.seq)}`;
  }

  private byEmail(email: string): User | undefined {
    const key = email.toLowerCase();
    for (const user of this.users.values()) if (user.email.toLowerCase() === key) return user;
    return undefined;
  }

  private issueCode(email: string): void {
    this.codes.set(email.toLowerCase(), {
      expiresAt: this.now().getTime() + CODE_TTL_MS,
      expired: false,
    });
  }

  private checkCode(email: string, code: string): Result<void, AuthError> {
    const pending = this.codes.get(email.toLowerCase());
    if (!pending) return err(authError("INVALID_CODE"));
    if (code !== CODE) return err(authError("INVALID_CODE"));
    if (pending.expired || pending.expiresAt <= this.now().getTime()) {
      return err(authError("EXPIRED_CODE"));
    }
    return ok(undefined);
  }

  private userOfSession(refreshToken: string): User | undefined {
    const authId = this.sessions.get(refreshToken);
    return authId ? this.users.get(authId) : undefined;
  }

  private revokeSessions(authId: string): void {
    for (const [token, owner] of this.sessions) if (owner === authId) this.sessions.delete(token);
  }

  private openSession(user: User, isNewUser: boolean): ProviderSession {
    const refreshToken = `mem.${user.authId}.${String(++this.seq)}`;
    this.sessions.set(refreshToken, user.authId);
    return this.issueAccess(user, refreshToken, isNewUser);
  }

  private issueAccess(user: User, refreshToken: string, isNewUser: boolean): ProviderSession {
    const accessToken = `mem.${user.authId}.${String(++this.seq)}`;
    const expiresAt = this.now().getTime() + ACCESS_TTL_MS;
    this.accessTokens.set(accessToken, { authId: user.authId, expiresAt });
    return {
      authId: user.authId,
      accessToken,
      accessTokenExpiresAt: new Date(expiresAt),
      refreshToken,
      emailVerified: user.verified,
      isNewUser,
    };
  }
}
