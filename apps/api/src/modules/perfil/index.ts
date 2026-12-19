export type { ProfileRepository } from "./application/profile-repository.js";
export {
  createProfileIdResolver,
  ensureProfile,
  type EnsureProfileDeps,
} from "./application/ensure-profile.js";
export type { Profile, Preferences } from "./domain/profile.js";
export { registerPerfilRoutes } from "./http/routes.js";
export type { PerfilRoutesDeps } from "./http/routes.js";
export { currentProfile, requireProfile } from "./http/require-profile.js";
export { InMemoryProfileRepository } from "./infrastructure/in-memory-profile-repository.js";
export { DrizzleProfileRepository } from "./infrastructure/drizzle-profile-repository.js";
export { deleteAccount, type DeleteAccountDeps } from "./application/delete-account.js";
export { exportData, type DataExportResult } from "./application/export-data.js";
