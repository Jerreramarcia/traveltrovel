export type {
  AuthProvider,
  LoginMethod,
  ProviderSession,
  RegisterOutcome,
} from "./application/auth-provider.js";
export type { AuthError, AuthErrorCode } from "./application/auth-error.js";
export { toDomainError } from "./application/auth-error.js";
export * from "./application/use-cases.js";
export type { AccountDeleted, AccountRegistered } from "./domain/events.js";
export { InMemoryAuthProvider } from "./infrastructure/in-memory-auth-provider.js";
export type { ProfileIdResolver } from "./application/profile-id-resolver.js";
export { registerIdentidadRoutes } from "./http/routes.js";
export type { IdentidadRoutesDeps } from "./http/routes.js";
export { NeonAuthProvider } from "./infrastructure/neon/neon-auth-provider.js";
export { NeonUserDirectory } from "./infrastructure/neon/neon-user-directory.js";
