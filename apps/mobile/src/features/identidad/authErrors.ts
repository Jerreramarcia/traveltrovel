import type { ApiResult } from "./authApi";

export type AuthErrorKey =
  | "auth.errors.invalidCode"
  | "auth.errors.expiredCode"
  | "auth.errors.invalidCredentials"
  | "auth.errors.rateLimited"
  | "auth.errors.googleEmailConflict"
  | "auth.errors.weakPassword"
  | "auth.errors.unavailable"
  | "auth.errors.generic";

/** Mensaje (clave de i18n) de un fallo de la API. */
export function authErrorKey(failure: Extract<ApiResult<unknown>, { ok: false }>): AuthErrorKey {
  if (failure.status === 429 || failure.code === "RATE_LIMITED") return "auth.errors.rateLimited";
  switch (failure.code) {
    case "INVALID_CODE":
      return "auth.errors.invalidCode";
    case "EXPIRED_CODE":
      return "auth.errors.expiredCode";
    case "INVALID_CREDENTIALS":
      return "auth.errors.invalidCredentials";
    case "GOOGLE_EMAIL_CONFLICT":
      return "auth.errors.googleEmailConflict";
    case "WEAK_PASSWORD":
      return "auth.errors.weakPassword";
    case "AUTH_PROVIDER_UNAVAILABLE":
      return "auth.errors.unavailable";
    default:
      // Sin respuesta (red, plazo) o 5xx: el servidor no está al alcance.
      return failure.status === 0 || failure.status >= 500
        ? "auth.errors.unavailable"
        : "auth.errors.generic";
  }
}
