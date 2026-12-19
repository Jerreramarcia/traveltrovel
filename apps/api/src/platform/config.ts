import { z } from "zod";

export type Environment = "local" | "staging" | "production";

export type Config = {
  environment: Environment;
  databaseUrl: string;
  sentryDsn: string | undefined;
};

const EnvSchema = z.object({
  DATABASE_URL: z
    .string()
    .regex(/^postgres(ql)?:\/\/.+/, "debe ser una URL postgres:// o postgresql://"),
  ENVIRONMENT: z.enum(["local", "staging", "production"]),
  SENTRY_DSN: z.string().min(1).optional(),
});

export function loadConfig(env: Record<string, unknown>): Config {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
    throw new Error(`Configuración inválida: ${problems.join("; ")}`);
  }
  return {
    environment: parsed.data.ENVIRONMENT,
    databaseUrl: parsed.data.DATABASE_URL,
    sentryDsn: parsed.data.SENTRY_DSN,
  };
}
