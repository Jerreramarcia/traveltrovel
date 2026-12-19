import { err, ok, type Result } from "@app/shared";
import type { EventBus } from "../../../platform/events.js";
import type { AccountRegistered } from "../domain/events.js";
import { isValidPassword } from "../domain/password-rules.js";
import { authError, type AuthError } from "./auth-error.js";
import type { AuthProvider, LoginMethod, ProviderSession } from "./auth-provider.js";

export type IdentityDeps = {
  auth: AuthProvider;
  events: EventBus;
  /** Reloj inyectable para los tests. */
  now?: () => Date;
};

type R<T> = Promise<Result<T, AuthError>>;
const clock = (deps: IdentityDeps) => (deps.now ?? (() => new Date()))();

export async function registerAccount(
  deps: IdentityDeps,
  input: { name: string; email: string; password: string; acceptedDocuments: string[] },
): R<void> {
  if (!isValidPassword(input.password)) return err(authError("WEAK_PASSWORD"));
  const registered = await deps.auth.register({
    name: input.name,
    email: input.email,
    password: input.password,
  });
  if (!registered.ok) return registered;
  // Si el correo ya existía, no se publica nada y la respuesta es la misma.
  if (registered.value.status === "exists") return ok(undefined);
  const event: AccountRegistered = {
    type: "identidad.AccountRegistered",
    occurredAt: clock(deps),
    authId: registered.value.authId,
    name: input.name,
    email: input.email,
    acceptedDocuments: input.acceptedDocuments,
  };
  await deps.events.publish(event);
  return ok(undefined);
}

export function verifyEmail(deps: IdentityDeps, email: string, code: string): R<ProviderSession> {
  return deps.auth.verifyEmail(email, code);
}

/** Reenvía el código de verificación. No revela si el correo tiene cuenta: el puerto responde `ok` igual. */
export function sendVerificationCode(deps: IdentityDeps, email: string): R<void> {
  return deps.auth.sendVerificationCode(email);
}

export function signIn(deps: IdentityDeps, email: string, password: string): R<ProviderSession> {
  return deps.auth.signIn(email, password);
}

export function refreshSession(deps: IdentityDeps, refreshToken: string): R<ProviderSession> {
  return deps.auth.refresh(refreshToken);
}

export function signOut(deps: IdentityDeps, refreshToken: string): R<void> {
  return deps.auth.signOut(refreshToken);
}

export function requestPasswordReset(deps: IdentityDeps, email: string): R<void> {
  return deps.auth.requestPasswordReset(email);
}

export async function resetPassword(
  deps: IdentityDeps,
  email: string,
  code: string,
  newPassword: string,
): R<void> {
  if (!isValidPassword(newPassword)) return err(authError("WEAK_PASSWORD"));
  return deps.auth.resetPassword(email, code, newPassword);
}

/** Mismo mensaje que el 401 de `requireAuth`: no distingue el motivo. */
const NOT_AUTHENTICATED = authError("UNAUTHENTICATED", "No autenticado");

/**
 * Cambia la contraseña de la sesión de `refreshToken`, que debe ser de `expectedAuthId` (la
 * persona autenticada por Bearer): si es de otra cuenta o no vale, `UNAUTHENTICATED` y no se
 * toca nada.
 */
export async function changePassword(
  deps: IdentityDeps,
  refreshToken: string,
  expectedAuthId: string,
  current: string,
  next: string,
): R<ProviderSession> {
  if (!isValidPassword(next)) return err(authError("WEAK_PASSWORD"));
  const owner = await deps.auth.refresh(refreshToken);
  if (!owner.ok) {
    return owner.error.code === "AUTH_PROVIDER_UNAVAILABLE" ? owner : err(NOT_AUTHENTICATED);
  }
  if (owner.value.authId !== expectedAuthId) return err(NOT_AUTHENTICATED);
  // Si Neon renovó la cookie al comprobar la sesión, vale la nueva.
  return deps.auth.changePassword(owner.value.refreshToken, current, next);
}

export function listLoginMethods(deps: IdentityDeps, authId: string): R<LoginMethod[]> {
  return deps.auth.listLoginMethods(authId);
}

export function unlinkGoogle(deps: IdentityDeps, authId: string): R<void> {
  return deps.auth.unlinkGoogle(authId);
}

export function startGoogle(
  deps: IdentityDeps,
  callbackUrl: string,
): R<{ redirectUrl: string; challenge: string }> {
  return deps.auth.startGoogle(callbackUrl);
}

/** Canjea el verificador de Google; si la persona es nueva, publica `AccountRegistered` sin documentos. */
export async function exchangeGoogle(
  deps: IdentityDeps,
  verifier: string,
  challenge: string,
): R<ProviderSession> {
  const session = await deps.auth.exchangeGoogle(verifier, challenge);
  if (!session.ok || !session.value.isNewUser) return session;
  const token = await deps.auth.verifyAccessToken(session.value.accessToken);
  if (!token.ok) return token;
  const event: AccountRegistered = {
    type: "identidad.AccountRegistered",
    occurredAt: clock(deps),
    authId: session.value.authId,
    name: token.value.name ?? token.value.email.split("@")[0] ?? token.value.email,
    email: token.value.email,
    acceptedDocuments: [],
  };
  await deps.events.publish(event);
  return session;
}
