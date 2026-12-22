import { z } from "zod";

export type Environment = "local" | "staging" | "production";

export type AuthConfig = {
  /** Base de auth de Neon (ADR 0003). */
  url: string;
  jwksUrl: string;
  /** Cabecera `Origin` que se envía a Neon. */
  origin: string;
  /** Cuenta de servicio con rol `admin` (secretos del Worker). */
  adminEmail: string;
  adminPassword: string;
  /** Clave HMAC con la que se firma el `state` de la vuelta de Google. */
  stateSecret: string;
};

export type Config = {
  environment: Environment;
  databaseUrl: string;
  sentryDsn: string | undefined;
  /** Base de Nominatim, el proveedor de búsqueda de sitios (solo la conoce su adaptador). */
  geocoderUrl: string;
  /** Base de la web mínima de las invitaciones: el enlace que se comparte es `<base>/i/<token>`. */
  inviteBaseUrl: string;
  auth: AuthConfig;
};

const EnvSchema = z
  .object({
    DATABASE_URL: z
      .string()
      .regex(/^postgres(ql)?:\/\/.+/, "debe ser una URL postgres:// o postgresql://"),
    ENVIRONMENT: z.enum(["local", "staging", "production"]),
    // Una variable vacía (p. ej. `SENTRY_DSN=` en .dev.vars) cuenta como ausente.
    SENTRY_DSN: z.preprocess((v) => (v === "" ? undefined : v), z.string().optional()),
    // `vars` de wrangler.jsonc por entorno.
    NEON_AUTH_URL: z.url({ protocol: /^https$/, error: "debe ser una URL https" }),
    NEON_AUTH_JWKS_URL: z.url({ protocol: /^https$/, error: "debe ser una URL https" }),
    GEOCODER_URL: z.url({ protocol: /^https$/, error: "debe ser una URL https" }),
    AUTH_ORIGIN: z.url({ protocol: /^https?$/, error: "debe ser una URL http(s)" }),
    INVITE_BASE_URL: z.url({ protocol: /^https?$/, error: "debe ser una URL http(s)" }),
    // Secretos (`wrangler secret put`). Los mensajes de zod no incluyen el valor.
    AUTH_ADMIN_EMAIL: z.email({ error: "debe ser un correo" }),
    AUTH_ADMIN_PASSWORD: z.string({ error: "es obligatoria" }).min(1, "es obligatoria"),
    AUTH_STATE_SECRET: z
      .string({ error: "es obligatoria" })
      .min(32, "debe tener al menos 32 caracteres"),
  })
  .superRefine((env, ctx) => {
    // Solo en local se habla con Neon como `http://localhost`; en los Workers, siempre https.
    if (env.ENVIRONMENT !== "local" && !env.AUTH_ORIGIN.startsWith("https://")) {
      ctx.addIssue({
        code: "custom",
        path: ["AUTH_ORIGIN"],
        message: "debe ser https fuera de local",
      });
    }
    if (env.ENVIRONMENT !== "local" && !env.INVITE_BASE_URL.startsWith("https://")) {
      ctx.addIssue({
        code: "custom",
        path: ["INVITE_BASE_URL"],
        message: "debe ser https fuera de local",
      });
    }
  });

export function loadConfig(env: Record<string, unknown>): Config {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
    throw new Error(`Configuración inválida: ${problems.join("; ")}`);
  }
  const data = parsed.data;
  return {
    environment: data.ENVIRONMENT,
    databaseUrl: data.DATABASE_URL,
    sentryDsn: data.SENTRY_DSN,
    geocoderUrl: data.GEOCODER_URL,
    // Sin barra final: el enlace se arma con `/i/<token>`.
    inviteBaseUrl: data.INVITE_BASE_URL.replace(/\/+$/, ""),
    auth: {
      url: data.NEON_AUTH_URL,
      jwksUrl: data.NEON_AUTH_JWKS_URL,
      origin: data.AUTH_ORIGIN,
      adminEmail: data.AUTH_ADMIN_EMAIL,
      adminPassword: data.AUTH_ADMIN_PASSWORD,
      stateSecret: data.AUTH_STATE_SECRET,
    },
  };
}
