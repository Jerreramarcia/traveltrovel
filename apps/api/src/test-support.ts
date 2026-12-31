// Ayudas solo para tests: dependencias de identidad en memoria y una config de prueba.
import {
  InMemoryGeocoding,
  LinkMapResolver,
  LocalTimeZoneLookup,
  StraightLineEstimator,
  type Geocoding,
  type MapLinkResolver,
  type TimeZoneLookup,
  type TravelTimeEstimator,
} from "./modules/lugares/index.js";
import { createProfileIdResolver, InMemoryProfileRepository } from "./modules/perfil/index.js";
import { InMemoryAcceptanceRepository } from "./modules/soporte-legal/index.js";
import { InMemoryTripRepository } from "./modules/viajes/index.js";
import { InMemoryGroupRepository } from "./modules/grupo/index.js";
import { InMemoryNotificationRepository } from "./modules/notificaciones/index.js";
import {
  InMemoryExchangeRates,
  InMemoryExpenseRepository,
  InMemoryReceiptOcr,
} from "./modules/gastos/index.js";
import { InMemoryBookingRepository } from "./modules/cartera/index.js";
import {
  InMemoryMemoryRepository,
  InMemoryPhotoRepository,
  InMemoryPlanMediaRepository,
  InMemoryVideoRepository,
} from "./modules/medios/index.js";
import { InMemoryPlanRepository, InMemorySearchIndex } from "./modules/planes/index.js";
import { InMemorySavedRepository } from "./modules/guardados/index.js";
import { InMemoryReportRepository, InMemoryReviewRepository } from "./modules/comunidad/index.js";
import { InMemoryAuthProvider } from "./modules/identidad/testing.js";
import type { ProfileIdResolver } from "./modules/identidad/index.js";
import type { Config } from "./platform/config.js";
import { createEventBus, type EventBus } from "./platform/events.js";
import { InMemoryFileStorage } from "./platform/in-memory-file-storage.js";
import { InMemoryRateLimiter, type RateLimiter } from "./platform/rate-limit.js";

export const TEST_STATE_SECRET = "0123456789abcdef0123456789abcdef";

export function testConfig(overrides: Partial<Config> = {}): Config {
  return {
    environment: "local",
    databaseUrl: "postgres://x/y",
    sentryDsn: undefined,
    geocoderUrl: "https://nominatim.test",
    ratesUrl: "https://rates.test/v1",
    receiptModel: "@cf/test/receipt-model",
    receiptReadsPerDay: 20,
    inviteBaseUrl: "http://localhost:8788",
    corsOrigins: [],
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

export type TestIdentidad = {
  auth: InMemoryAuthProvider;
  events: EventBus;
  rateLimiter: RateLimiter;
  profiles: ProfileIdResolver;
  profileRepository: InMemoryProfileRepository;
  acceptanceRepository: InMemoryAcceptanceRepository;
  geocoding: Geocoding;
  mapLinks: MapLinkResolver;
  travelEstimator: TravelTimeEstimator;
  tripRepository: InMemoryTripRepository;
  groupRepository: InMemoryGroupRepository;
  notificationRepository: InMemoryNotificationRepository;
  expenseRepository: InMemoryExpenseRepository;
  exchangeRates: InMemoryExchangeRates;
  receiptOcr: InMemoryReceiptOcr;
  timeZones: TimeZoneLookup;
  fileStorage: InMemoryFileStorage;
  bookingRepository: InMemoryBookingRepository;
  photoRepository: InMemoryPhotoRepository;
  videoRepository: InMemoryVideoRepository;
  memoryRepository: InMemoryMemoryRepository;
  planMediaRepository: InMemoryPlanMediaRepository;
  planRepository: InMemoryPlanRepository;
  searchIndex: InMemorySearchIndex;
  savedRepository: InMemorySavedRepository;
  reviewRepository: InMemoryReviewRepository;
  reportRepository: InMemoryReportRepository;
  clock: { now: number };
};

/** Dependencias de identidad en memoria; `clock.now` (ms) gobierna auth y límite a la vez. */
export function testIdentidad(): TestIdentidad {
  const clock = { now: Date.parse("2026-12-19T10:00:00Z") };
  const profileRepository = new InMemoryProfileRepository();
  const geocoding = new InMemoryGeocoding();
  return {
    auth: new InMemoryAuthProvider(() => new Date(clock.now)),
    events: createEventBus(),
    rateLimiter: new InMemoryRateLimiter(() => clock.now),
    // El mismo resolvedor que en producción, sobre el repositorio en memoria.
    profiles: createProfileIdResolver({ repo: profileRepository, now: () => new Date(clock.now) }),
    profileRepository,
    acceptanceRepository: new InMemoryAcceptanceRepository(),
    geocoding,
    // Sin red en los tests: los enlaces cortos fallan, los largos se leen sin pedirlos.
    mapLinks: new LinkMapResolver({
      fetch: () => Promise.reject(new Error("sin red en los tests")),
      geocoding,
    }),
    travelEstimator: new StraightLineEstimator(),
    tripRepository: new InMemoryTripRepository(),
    groupRepository: new InMemoryGroupRepository(),
    notificationRepository: new InMemoryNotificationRepository(),
    expenseRepository: new InMemoryExpenseRepository(),
    // JPY a 162,53 por euro y USD a 1,10: los tipos de los tests de `gastos`.
    exchangeRates: new InMemoryExchangeRates({ JPY: "162.530000000000", USD: "1.100000000000" }),
    receiptOcr: new InMemoryReceiptOcr({
      total: "12,50",
      currency: "EUR",
      merchant: "Café Central",
      date: "2026-12-19",
    }),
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
    clock,
  };
}
