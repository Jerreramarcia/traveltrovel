import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import openapiTS, { astToString, type OpenAPI3 } from "openapi-typescript";
import { createApp } from "../app.js";
import { InMemoryAuthProvider } from "../modules/identidad/index.js";
import {
  InMemoryGeocoding,
  LinkMapResolver,
  LocalTimeZoneLookup,
  StraightLineEstimator,
} from "../modules/lugares/index.js";
import { InMemoryTripRepository } from "../modules/viajes/index.js";
import { InMemoryGroupRepository } from "../modules/grupo/index.js";
import { InMemoryBookingRepository } from "../modules/cartera/index.js";
import {
  InMemoryMemoryRepository,
  InMemoryPhotoRepository,
  InMemoryPlanMediaRepository,
  InMemoryVideoRepository,
} from "../modules/medios/index.js";
import { InMemoryPlanRepository, InMemorySearchIndex } from "../modules/planes/index.js";
import { InMemoryNotificationRepository } from "../modules/notificaciones/index.js";
import {
  InMemoryExchangeRates,
  InMemoryExpenseRepository,
  InMemoryReceiptOcr,
} from "../modules/gastos/index.js";
import { InMemorySavedRepository } from "../modules/guardados/index.js";
import { InMemoryReportRepository, InMemoryReviewRepository } from "../modules/comunidad/index.js";
import { InMemoryProfileRepository } from "../modules/perfil/index.js";
import { InMemoryAcceptanceRepository } from "../modules/soporte-legal/index.js";
import { InMemorySettingsRepository } from "../modules/sistema/index.js";
import { InMemoryFileStorage } from "../platform/in-memory-file-storage.js";
import { createEventBus } from "../platform/events.js";
import { InMemoryRateLimiter } from "../platform/rate-limit.js";
import { createConsoleLogger, noopErrorReporter } from "../platform/observability.js";

const contractsDir = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../../packages/contracts",
);
const jsonPath = resolve(contractsDir, "openapi.json");
const typesPath = resolve(contractsDir, "src/generated/openapi.d.ts");

const geocoding = new InMemoryGeocoding();

// App con dependencias en memoria y config mínima: el documento no depende de nada real.
const app = createApp({
  config: {
    environment: "local",
    databaseUrl: "postgres://generate/openapi",
    sentryDsn: undefined,
    geocoderUrl: "https://nominatim.test",
    ratesUrl: "https://rates.test/v1",
    receiptModel: "@cf/test/receipt-model",
    receiptReadsPerDay: 20,
    inviteBaseUrl: "http://localhost:8788",
    corsOrigins: [],
    auth: {
      url: "https://auth.invalid/neondb/auth",
      jwksUrl: "https://auth.invalid/neondb/auth/.well-known/jwks.json",
      origin: "http://localhost",
      adminEmail: "admin@example.test",
      adminPassword: "sin-uso",
      stateSecret: "sin-uso-sin-uso-sin-uso-sin-uso-sin-uso",
    },
  },
  settings: new InMemorySettingsRepository(null),
  errorReporter: noopErrorReporter,
  logger: createConsoleLogger(),
  auth: new InMemoryAuthProvider(),
  events: createEventBus(),
  rateLimiter: new InMemoryRateLimiter(),
  profiles: () => Promise.resolve("00000000-0000-4000-8000-000000000000"),
  profileRepository: new InMemoryProfileRepository(),
  acceptanceRepository: new InMemoryAcceptanceRepository(),
  geocoding,
  mapLinks: new LinkMapResolver({ fetch, geocoding }),
  travelEstimator: new StraightLineEstimator(),
  tripRepository: new InMemoryTripRepository(),
  groupRepository: new InMemoryGroupRepository(),
  notificationRepository: new InMemoryNotificationRepository(),
  expenseRepository: new InMemoryExpenseRepository(),
  exchangeRates: new InMemoryExchangeRates(),
  receiptOcr: new InMemoryReceiptOcr(),
  timeZones: new LocalTimeZoneLookup(),
  fileStorage: new InMemoryFileStorage(),
  bookingRepository: new InMemoryBookingRepository(),
  photoRepository: new InMemoryPhotoRepository(),
  videoRepository: new InMemoryVideoRepository(),
  memoryRepository: new InMemoryMemoryRepository(),
  planMediaRepository: new InMemoryPlanMediaRepository(),
  planRepository: new InMemoryPlanRepository(),
  searchIndex: new InMemorySearchIndex(),
  savedRepository: new InMemorySavedRepository(),
  reviewRepository: new InMemoryReviewRepository(),
  reportRepository: new InMemoryReportRepository(),
});

const document = app.getOpenAPI31Document({
  openapi: "3.1.0",
  info: { title: "API", version: "1" },
});

const json = `${JSON.stringify(document, null, 2)}\n`;
await writeFile(jsonPath, json);

const ast = await openapiTS(document as unknown as OpenAPI3);
await mkdir(dirname(typesPath), { recursive: true });
await writeFile(typesPath, astToString(ast).replace(/\r\n/g, "\n"));

console.log(`Generado ${jsonPath} y ${typesPath}`);
