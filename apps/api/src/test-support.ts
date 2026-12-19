// Ayudas solo para tests: dependencias de identidad en memoria y una config de prueba.
import { InMemoryAuthProvider } from "./modules/identidad/testing.js";
import type { ProfileIdResolver } from "./modules/identidad/index.js";
import type { Config } from "./platform/config.js";
import { createEventBus, type EventBus } from "./platform/events.js";
import { InMemoryRateLimiter, type RateLimiter } from "./platform/rate-limit.js";

export const TEST_STATE_SECRET = "0123456789abcdef0123456789abcdef";

export function testConfig(overrides: Partial<Config> = {}): Config {
  return {
    environment: "local",
    databaseUrl: "postgres://x/y",
    sentryDsn: undefined,
    auth: {
      url: "https://ep-x.neonauth.test/neondb/auth",
      jwksUrl: "https://ep-x.neonauth.test/neondb/auth/.well-known/jwks.json",
      origin: "http://localhost",
      adminEmail: "admin@example.test",
      adminPassword: "clave-admin-1",
      stateSecret: TEST_STATE_SECRET,
    },
    ...overrides,
  };
}

/** UUID estable por `authId`, como lo hará `ensureProfile` con el perfil real. */
export function fakeProfiles(): ProfileIdResolver {
  const ids = new Map<string, string>();
  return (authId) => {
    let id = ids.get(authId);
    if (!id) {
      id = crypto.randomUUID();
      ids.set(authId, id);
    }
    return Promise.resolve(id);
  };
}

export type TestIdentidad = {
  auth: InMemoryAuthProvider;
  events: EventBus;
  rateLimiter: RateLimiter;
  profiles: ProfileIdResolver;
  clock: { now: number };
};

/** Dependencias de identidad en memoria; `clock.now` (ms) gobierna auth y límite a la vez. */
export function testIdentidad(): TestIdentidad {
  const clock = { now: Date.parse("2026-12-19T10:00:00Z") };
  return {
    auth: new InMemoryAuthProvider(() => new Date(clock.now)),
    events: createEventBus(),
    rateLimiter: new InMemoryRateLimiter(() => clock.now),
    profiles: fakeProfiles(),
    clock,
  };
}
