// Entrada solo para tests: importa vitest, así que el Worker nunca debe cargarla.
export { runAuthProviderContract } from "./application/auth-provider.contract.js";
export type { AuthContractHelpers } from "./application/auth-provider.contract.js";
export { InMemoryAuthProvider } from "./infrastructure/in-memory-auth-provider.js";
