import { createApi, createApp, type AppDeps, type Jobs } from "./app.js";
import {
  LinkMapResolver,
  LocalTimeZoneLookup,
  LruGeocodingCache,
  NominatimGeocoding,
  createWorkersGeocodingCache,
  createWorkersRequestGate,
  StraightLineEstimator,
} from "./modules/lugares/index.js";
import { NeonAuthProvider } from "./modules/identidad/index.js";
import { createProfileIdResolver, DrizzleProfileRepository } from "./modules/perfil/index.js";
import { DrizzleTripRepository } from "./modules/viajes/index.js";
import { DrizzleGroupRepository } from "./modules/grupo/index.js";
import { DrizzleBookingRepository } from "./modules/cartera/index.js";
import {
  DrizzlePendingDeletions,
  DrizzlePhotoRepository,
  DrizzleMemoryRepository,
  DrizzlePlanMediaRepository,
  DrizzleVideoRepository,
} from "./modules/medios/index.js";
import { DrizzlePlanRepository, PostgresSearchIndex } from "./modules/planes/index.js";
import { DrizzleSavedRepository } from "./modules/guardados/index.js";
import { DrizzleReportRepository, DrizzleReviewRepository } from "./modules/comunidad/index.js";
import { DrizzleNotificationRepository } from "./modules/notificaciones/index.js";
import {
  DrizzleExpenseRepository,
  FrankfurterExchangeRates,
  WorkersAiReceiptOcr,
  type AiBinding,
} from "./modules/gastos/index.js";
import { DrizzleAcceptanceRepository } from "./modules/soporte-legal/index.js";
import { DrizzleSettingsRepository } from "./modules/sistema/index.js";
import { loadConfig, type AuthConfig, type Config } from "./platform/config.js";
import { createEventBus } from "./platform/events.js";
import { R2FileStorage, type R2BucketLike } from "./platform/r2-file-storage.js";
import {
  createWorkersRateLimiter,
  type RateLimitBinding,
  type RateLimiter,
} from "./platform/rate-limit.js";
import { createDb, type Db } from "./platform/db.js";
import {
  composeErrorReporters,
  createConsoleLogger,
  createLoggingErrorReporter,
  type ErrorReporter,
  type Logger,
} from "./platform/observability.js";
import { GEOCODER_USER_AGENT } from "./platform/version.js";
import { createSentryErrorReporter, withSentryRequest } from "./platform/sentry-error-reporter.js";

/** Frankfurter (BCE) sin clave: si no responde en 5 s, no hay tipos y el gasto en otra divisa falla. */
const RATES_TIMEOUT_MS = 5000;

/** Workers AI lee un ticket en unos segundos: pasado esto, la lectura falla con un 503. */
const RECEIPT_TIMEOUT_MS = 20_000;

/** Nominatim es un servicio público de uso justo: si no responde en 4 s, la búsqueda falla. */
const GEOCODER_TIMEOUT_MS = 4000;

/** Una sola por isolate: sobrevive entre peticiones (la `Geocoding` se arma en cada una). */
const searchMemory = new LruGeocodingCache(200, 24 * 60 * 60);

type Handler = {
  fetch(request: Request, env: Record<string, unknown>, ctx: ExecutionContext): Promise<Response>;
  /** Cron Triggers (`triggers.crons` de wrangler.jsonc): cada hora, «¿Qué tal fue?». */
  scheduled(
    controller: ScheduledController,
    env: Record<string, unknown>,
    ctx: ExecutionContext,
  ): Promise<void>;
};

const internalError = () =>
  Response.json({ error: { code: "INTERNAL_ERROR", message: "Error interno" } }, { status: 500 });

/**
 * Una instancia de `NeonAuthProvider` por isolate, no por petición: así sobreviven sus cachés
 * (sesión admin y JWKS). Se rehace solo si cambian los valores de la config.
 */
let authMemo: { config: AuthConfig; provider: NeonAuthProvider } | undefined;
function authProviderFor(config: AuthConfig): NeonAuthProvider {
  const same =
    authMemo &&
    authMemo.config.url === config.url &&
    authMemo.config.jwksUrl === config.jwksUrl &&
    authMemo.config.origin === config.origin &&
    authMemo.config.adminEmail === config.adminEmail &&
    authMemo.config.adminPassword === config.adminPassword;
  if (authMemo && same) return authMemo.provider;
  const provider = new NeonAuthProvider({
    authUrl: config.url,
    jwksUrl: config.jwksUrl,
    origin: config.origin,
    admin: { email: config.adminEmail, password: config.adminPassword },
  });
  authMemo = { config, provider };
  return provider;
}

/**
 * Bindings `ratelimits` de wrangler.jsonc, uno por límite escalado (`scaledLimit`): 1 por 60 s
 * para casi todas las políticas de identidad, 5 por 60 s para `entrar` por IP y para aceptar y
 * crear invitaciones, y 30 por 60 s para las búsquedas de `lugares` y la vista previa de una
 * invitación.
 */
export const RATE_LIMIT_BINDINGS = [
  { limit: 1, name: "RATE_LIMIT_1" },
  { limit: 5, name: "RATE_LIMIT_5" },
  { limit: 30, name: "RATE_LIMIT_30" },
] as const;

let rateLimiterMemo: { bindings: RateLimitBinding[]; limiter: RateLimiter } | undefined;
function rateLimiterFor(env: Record<string, unknown>): RateLimiter {
  const bindings = RATE_LIMIT_BINDINGS.map(({ name }) => env[name] as RateLimitBinding | undefined);
  if (bindings.some((b) => !b)) throw new Error("Faltan bindings de Rate Limiting");
  const found = bindings as RateLimitBinding[];
  if (rateLimiterMemo && found.every((b, i) => b === rateLimiterMemo?.bindings[i])) {
    return rateLimiterMemo.limiter;
  }
  const limiter = createWorkersRateLimiter(
    RATE_LIMIT_BINDINGS.map(({ limit }, i) => ({ limit, binding: found[i] as RateLimitBinding })),
  );
  rateLimiterMemo = { bindings: found, limiter };
  return limiter;
}

/** Las sustituciones existen solo para las pruebas; en producción valen los valores por defecto. */
export type HandlerOverrides = {
  logger?: Logger;
  createDb?: typeof createDb;
  createApp?: typeof createApp;
  createJobs?: (deps: AppDeps) => Jobs;
};

/** Sin DSN los errores quedan al menos en los logs; con DSN van a los logs y a Sentry. */
function errorReporterFor(config: Config, logger: Logger): ErrorReporter {
  const loggingReporter = createLoggingErrorReporter(logger);
  return config.sentryDsn
    ? composeErrorReporters(loggingReporter, createSentryErrorReporter(config.environment))
    : loggingReporter;
}

/**
 * Las dependencias de la app sobre la conexión de esta invocación (en Workers no se comparte entre
 * peticiones): las mismas para `fetch` y para `scheduled`.
 */
function buildAppDeps(
  env: Record<string, unknown>,
  config: Config,
  database: Db,
  logger: Logger,
  errorReporter: ErrorReporter,
): AppDeps {
  // El resolvedor no guarda nada: se arma con el repositorio de esta conexión, no por isolate.
  const profileRepository = new DrizzleProfileRepository(database.db);
  const geocoderBinding = env["RATE_LIMIT_GEOCODER"] as RateLimitBinding | undefined;
  // Sin el límite global no se llama a Nominatim: es un error de configuración.
  if (!geocoderBinding) throw new Error("Falta el binding RATE_LIMIT_GEOCODER");
  const cache = createWorkersGeocodingCache();
  const geocoding = new NominatimGeocoding({
    baseUrl: config.geocoderUrl,
    fetch: (input, init) => fetch(input, init),
    userAgent: GEOCODER_USER_AGENT,
    timeoutMs: GEOCODER_TIMEOUT_MS,
    gate: createWorkersRequestGate(geocoderBinding),
    memory: searchMemory,
    ...(cache ? { cache } : {}),
  });
  // Sin el bucket no se sirven ni se guardan ficheros: es un error de configuración.
  const filesBucket = env["FILES"] as R2BucketLike | undefined;
  if (!filesBucket) throw new Error("Falta el binding FILES");
  const expenseRepository = new DrizzleExpenseRepository(database.db);
  return {
    config,
    settings: new DrizzleSettingsRepository(database.db),
    errorReporter,
    logger,
    auth: authProviderFor(config.auth),
    events: createEventBus(),
    rateLimiter: rateLimiterFor(env),
    profiles: createProfileIdResolver({ repo: profileRepository }),
    profileRepository,
    acceptanceRepository: new DrizzleAcceptanceRepository(database.db),
    geocoding,
    mapLinks: new LinkMapResolver({ fetch: (input, init) => fetch(input, init), geocoding }),
    travelEstimator: new StraightLineEstimator(),
    tripRepository: new DrizzleTripRepository(database.db),
    groupRepository: new DrizzleGroupRepository(database.db),
    notificationRepository: new DrizzleNotificationRepository(database.db),
    expenseRepository,
    exchangeRates: new FrankfurterExchangeRates({
      baseUrl: config.ratesUrl,
      fetch: (input, init) => fetch(input, init),
      repo: expenseRepository,
      // «Hoy» en UTC: el BCE publica a media tarde y un tipo de hoy no se guarda.
      today: () => new Date().toISOString().slice(0, 10),
      timeoutMs: RATES_TIMEOUT_MS,
    }),
    receiptOcr: new WorkersAiReceiptOcr({
      ai: env["AI"] as AiBinding | undefined,
      model: config.receiptModel,
      timeoutMs: RECEIPT_TIMEOUT_MS,
      logger,
    }),
    timeZones: new LocalTimeZoneLookup(),
    fileStorage: new R2FileStorage(filesBucket),
    pendingDeletions: new DrizzlePendingDeletions(database.db),
    bookingRepository: new DrizzleBookingRepository(database.db),
    photoRepository: new DrizzlePhotoRepository(database.db),
    videoRepository: new DrizzleVideoRepository(database.db),
    memoryRepository: new DrizzleMemoryRepository(database.db),
    planMediaRepository: new DrizzlePlanMediaRepository(database.db),
    planRepository: new DrizzlePlanRepository(database.db),
    searchIndex: new PostgresSearchIndex(database.db),
    savedRepository: new DrizzleSavedRepository(database.db),
    reviewRepository: new DrizzleReviewRepository(database.db),
    reportRepository: new DrizzleReportRepository(database.db),
  };
}

/** Raíz de composición: en cada petición carga la config y arma las dependencias. */
export function createHandler(overrides: HandlerOverrides = {}): Handler {
  const logger = overrides.logger ?? createConsoleLogger();
  const openDb = overrides.createDb ?? createDb;
  const buildApp = overrides.createApp ?? createApp;
  const buildJobs = overrides.createJobs ?? ((deps: AppDeps) => createApi(deps).jobs);

  return {
    async fetch(request, env, ctx) {
      let config;
      try {
        config = loadConfig(env);
      } catch (error) {
        // Nunca se sirve con una configuración a medias, y el cliente no ve el detalle.
        logger.error("invalid config", {
          message: error instanceof Error ? error.message : String(error),
        });
        return internalError();
      }

      // Se abre dentro del try: un `postgres()` que lance (URL mala) también acaba en el 500 JSON.
      let database: Db | undefined;
      try {
        database = openDb(config.databaseUrl);
        const app = buildApp(
          buildAppDeps(env, config, database, logger, errorReporterFor(config, logger)),
        );
        const serve = () => app.fetch(request, env, ctx);

        return config.sentryDsn
          ? await withSentryRequest(
              { dsn: config.sentryDsn, environment: config.environment },
              request,
              ctx,
              serve,
            )
          : await serve();
      } catch (error) {
        logger.error("request setup failed", {
          name: error instanceof Error ? error.name : typeof error,
          message: error instanceof Error ? error.message : String(error),
        });
        return internalError();
      } finally {
        if (database) ctx.waitUntil(database.close());
      }
    },

    // Monta las dependencias igual que `fetch`. Nunca lanza: los fallos van a `errorReporter` (o, si
    // no se llega a montar, a los logs) y el siguiente disparo vuelve a intentarlo.
    async scheduled(controller, env, ctx) {
      let config;
      try {
        config = loadConfig(env);
      } catch (error) {
        logger.error("invalid config", {
          message: error instanceof Error ? error.message : String(error),
        });
        return;
      }
      let database: Db | undefined;
      try {
        database = openDb(config.databaseUrl);
        const errorReporter = errorReporterFor(config, logger);
        const jobs = buildJobs(buildAppDeps(env, config, database, logger, errorReporter));
        try {
          await jobs.sendReviewPrompts(new Date(controller.scheduledTime));
        } catch (error) {
          errorReporter.capture(error, { job: "sendReviewPrompts" });
        }
      } catch (error) {
        logger.error("scheduled setup failed", {
          name: error instanceof Error ? error.name : typeof error,
          message: error instanceof Error ? error.message : String(error),
        });
      } finally {
        if (database) ctx.waitUntil(database.close());
      }
    },
  };
}

export default createHandler();
