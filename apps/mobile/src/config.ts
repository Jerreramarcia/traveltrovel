import type { Result } from "@app/shared";
import { z } from "zod";

/**
 * Nombre visible de la app (provisional). `@app/shared` tiene el mismo valor para la API: lo
 * comprueba `config.test.ts`.
 */
export const APP_NAME = "TravelTrovel";

const emptyToUndefined = (value: unknown) => (value === "" ? undefined : value);

const appConfigSchema = z.object({
  environment: z.preprocess(
    emptyToUndefined,
    z.enum(["local", "staging", "production"]).default("local"),
  ),
  apiUrl: z.preprocess(emptyToUndefined, z.url()),
  // Un DSN solo con espacios cuenta como ausente.
  sentryDsn: z.preprocess(
    (value) => (typeof value === "string" ? emptyToUndefined(value.trim()) : value),
    z.string().optional(),
  ),
});

export type AppConfig = z.infer<typeof appConfigSchema>;

const ENV_NAMES: Record<keyof AppConfig, string> = {
  environment: "EXPO_PUBLIC_APP_ENV",
  apiUrl: "EXPO_PUBLIC_API_URL",
  sentryDsn: "EXPO_PUBLIC_SENTRY_DSN",
};

export type AppEnv = {
  EXPO_PUBLIC_APP_ENV?: string | undefined;
  EXPO_PUBLIC_API_URL?: string | undefined;
  EXPO_PUBLIC_SENTRY_DSN?: string | undefined;
};

/** Valida el entorno. Si falla, devuelve el nombre de cada variable mala. */
export function parseAppConfig(env: AppEnv): Result<AppConfig, string[]> {
  const parsed = appConfigSchema.safeParse({
    environment: env.EXPO_PUBLIC_APP_ENV,
    apiUrl: env.EXPO_PUBLIC_API_URL,
    sentryDsn: env.EXPO_PUBLIC_SENTRY_DSN,
  });
  if (parsed.success) return { ok: true, value: parsed.data };
  const names = parsed.error.issues.map((issue) => {
    const key = issue.path[0] as keyof AppConfig;
    return ENV_NAMES[key];
  });
  return { ok: false, error: [...new Set(names)] };
}

// Expo solo incrusta las variables EXPO_PUBLIC_* si se leen así, una a una.
export const appConfig = parseAppConfig({
  EXPO_PUBLIC_APP_ENV: process.env.EXPO_PUBLIC_APP_ENV,
  EXPO_PUBLIC_API_URL: process.env.EXPO_PUBLIC_API_URL,
  EXPO_PUBLIC_SENTRY_DSN: process.env.EXPO_PUBLIC_SENTRY_DSN,
});
