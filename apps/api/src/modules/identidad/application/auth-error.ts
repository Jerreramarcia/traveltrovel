import { DomainError, type DomainErrorStatus } from "@app/shared";

/** Códigos del módulo; coinciden con los de `ERROR_CODES` (la capa application no importa contracts). */
export type AuthErrorCode =
  | "UNAUTHENTICATED"
  | "INVALID_CREDENTIALS"
  | "INVALID_CODE"
  | "EXPIRED_CODE"
  | "WEAK_PASSWORD"
  | "LAST_LOGIN_METHOD"
  | "GOOGLE_EMAIL_CONFLICT"
  | "AUTH_PROVIDER_UNAVAILABLE"
  | "RATE_LIMITED";

export type AuthError = { code: AuthErrorCode; message: string };

export const AUTH_ERROR_STATUS: Record<AuthErrorCode, DomainErrorStatus> = {
  UNAUTHENTICATED: 401,
  INVALID_CREDENTIALS: 401,
  INVALID_CODE: 400,
  EXPIRED_CODE: 400,
  WEAK_PASSWORD: 400,
  LAST_LOGIN_METHOD: 409,
  GOOGLE_EMAIL_CONFLICT: 409,
  AUTH_PROVIDER_UNAVAILABLE: 503,
  RATE_LIMITED: 429,
};

export function authError(code: AuthErrorCode, message: string = code): AuthError {
  return { code, message };
}

/** Traduce el error del puerto a `DomainError` con su estado HTTP (lo usa `http/`). */
export function toDomainError(error: AuthError): DomainError {
  return new DomainError(error.code, error.message, AUTH_ERROR_STATUS[error.code]);
}
