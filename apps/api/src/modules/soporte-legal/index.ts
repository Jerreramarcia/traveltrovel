export type { AcceptanceRepository } from "./application/acceptance-repository.js";
export {
  acceptDocuments,
  listAcceptances,
  type AcceptedDocument,
  type ResolveProfileId,
} from "./application/legal-use-cases.js";
export { registerLegalRoutes } from "./http/routes.js";
export type { LegalRoutesDeps } from "./http/routes.js";
export { InMemoryAcceptanceRepository } from "./infrastructure/in-memory-acceptance-repository.js";
export { DrizzleAcceptanceRepository } from "./infrastructure/drizzle-acceptance-repository.js";
