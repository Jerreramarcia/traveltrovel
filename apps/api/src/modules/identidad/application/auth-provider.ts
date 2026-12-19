import type { Result } from "@app/shared";
import type { AuthError } from "./auth-error.js";

export type LoginMethod = "password" | "google";

export type ProviderSession = {
  authId: string;
  accessToken: string;
  accessTokenExpiresAt: Date;
  refreshToken: string;
  emailVerified: boolean;
  isNewUser: boolean;
};

export type VerifiedAccessToken = {
  authId: string;
  email: string;
  emailVerified: boolean;
  /** Nombre, si el proveedor lo da en el token. */
  name?: string;
};

/** `exists`: el correo ya tenía cuenta; no se crea nada y la API responde igual que en `created`. */
export type RegisterOutcome = { status: "created"; authId: string } | { status: "exists" };

type R<T> = Promise<Result<T, AuthError>>;

/** Puerto del proveedor de identidad. Solo el adaptador conoce al proveedor concreto (ADR 0003). */
export interface AuthProvider {
  /** No revela si el correo existe: si ya existía, devuelve `ok` sin crear nada. */
  register(input: { name: string; email: string; password: string }): R<RegisterOutcome>;
  sendVerificationCode(email: string): R<void>;
  verifyEmail(email: string, code: string): R<ProviderSession>;
  signIn(email: string, password: string): R<ProviderSession>;
  refresh(refreshToken: string): R<ProviderSession>;
  signOut(refreshToken: string): R<void>;
  /** Tampoco revela si el correo existe. */
  requestPasswordReset(email: string): R<void>;
  resetPassword(email: string, code: string, newPassword: string): R<void>;
  /** Cierra todas las demás sesiones, incluida la del `refreshToken` recibido, y devuelve una nueva. */
  changePassword(refreshToken: string, current: string, next: string): R<ProviderSession>;
  listLoginMethods(authId: string): R<LoginMethod[]>;
  /** Falla con `LAST_LOGIN_METHOD` si Google es el único método (o no hay Google que quitar). */
  unlinkGoogle(authId: string): R<void>;
  startGoogle(callbackUrl: string): R<{ redirectUrl: string; challenge: string }>;
  exchangeGoogle(verifier: string, challenge: string): R<ProviderSession>;
  verifyAccessToken(token: string): R<VerifiedAccessToken>;
  deleteIdentity(authId: string): R<void>;
}
