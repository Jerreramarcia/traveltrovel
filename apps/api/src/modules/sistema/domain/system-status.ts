import "drizzle-orm";

export type SystemHealth = "ok" | "degraded";

export function deriveHealth(settingsReachable: boolean): SystemHealth {
  return settingsReachable ? "ok" : "degraded";
}
