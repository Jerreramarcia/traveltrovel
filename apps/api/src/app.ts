import { OpenAPIHono } from "@hono/zod-openapi";
import { cors } from "hono/cors";
import {
  registerIdentidadRoutes,
  type AuthProvider,
  type ProfileIdResolver,
} from "./modules/identidad/index.js";
import {
  registerLugaresRoutes,
  type Geocoding,
  type MapLinkResolver,
  type TimeZoneLookup,
  type TravelTimeEstimator,
} from "./modules/lugares/index.js";
import {
  registerViajesRoutes,
  type TripExpenses,
  type TripRepository,
} from "./modules/viajes/index.js";
import {
  createTripMembership,
  newInvitationToken,
  registerGrupoRoutes,
  type GroupRepository,
} from "./modules/grupo/index.js";
import {
  createTripExpenses,
  registerGastosRoutes,
  type ExchangeRates,
  type ReceiptOcr,
  type ExpenseRepository,
  type TripParticipants,
} from "./modules/gastos/index.js";
import {
  createCarteraCleanup,
  registerCarteraRoutes,
  type BookingRepository,
  type TripMembers,
} from "./modules/cartera/index.js";
import {
  createMediosCleanup,
  createPlanMediaStore,
  registerMediosRoutes,
  type PhotoRepository,
  type PhotoTripMembers,
  type MemoryRepository,
  type PlanMediaRepository,
  type VideoRepository,
} from "./modules/medios/index.js";
import {
  noSavedPlans,
  registerPlanesRoutes,
  type PlanRepository,
  type SavedPlans,
  type SearchIndex,
} from "./modules/planes/index.js";
import {
  registerNotificacionesRoutes,
  type NotificationRepository,
} from "./modules/notificaciones/index.js";
import { registerPerfilRoutes, type ProfileRepository } from "./modules/perfil/index.js";
import { registerLegalRoutes, type AcceptanceRepository } from "./modules/soporte-legal/index.js";
import { registerSistemaRoutes, type SettingsRepository } from "./modules/sistema/index.js";
import { createDataExportRegistry } from "./platform/data-export.js";
import { uuidv7 } from "./platform/uuid.js";
import type { Config } from "./platform/config.js";
import { notFound, onError } from "./platform/errors.js";
import type { EventBus } from "./platform/events.js";
import type { FileStorage, PendingDeletions } from "./platform/file-storage.js";
import { withDeleteRetry } from "./platform/retrying-file-storage.js";
import type { RateLimiter } from "./platform/rate-limit.js";
import { defaultHook } from "./platform/validation.js";
import type { ErrorReporter, Logger } from "./platform/observability.js";

export type AppDeps = {
  config: Config;
  settings: SettingsRepository;
  errorReporter: ErrorReporter;
  logger: Logger;
  auth: AuthProvider;
  events: EventBus;
  rateLimiter: RateLimiter;
  profiles: ProfileIdResolver;
  profileRepository: ProfileRepository;
  acceptanceRepository: AcceptanceRepository;
  geocoding: Geocoding;
  mapLinks: MapLinkResolver;
  travelEstimator: TravelTimeEstimator;
  tripRepository: TripRepository;
  groupRepository: GroupRepository;
  notificationRepository: NotificationRepository;
  timeZones: TimeZoneLookup;
  expenseRepository: ExpenseRepository;
  exchangeRates: ExchangeRates;
  receiptOcr: ReceiptOcr;
  /** Ficheros de reservas y fotos (R2). */
  fileStorage: FileStorage;
  /** Claves de R2 cuyo borrado falló, para barrerlas en el siguiente borrado. */
  pendingDeletions?: PendingDeletions;
  bookingRepository: BookingRepository;
  photoRepository: PhotoRepository;
  videoRepository: VideoRepository;
  memoryRepository: MemoryRepository;
  planMediaRepository: PlanMediaRepository;
  planRepository: PlanRepository;
  searchIndex: SearchIndex;
  /** Lo implementa `guardados`; hasta entonces nadie tiene nada guardado. */
  savedPlans?: SavedPlans;
  /** Solo lo sustituyen los tests de `viajes`; por defecto, lo implementa `gastos` (`createTripExpenses`). */
  tripExpenses?: TripExpenses;
  /** Reloj en ms; solo lo sustituyen los tests. */
  now?: () => number;
};

export function createApp(deps: AppDeps): OpenAPIHono {
  const clock = deps.now;
  const dataExport = createDataExportRegistry();
  const app = new OpenAPIHono({ defaultHook });
  // Esquema de seguridad de las rutas privadas (`Authorization: Bearer <accessToken>`).
  app.openAPIRegistry.registerComponent("securitySchemes", "bearerAuth", {
    type: "http",
    scheme: "bearer",
  });
  // CORS solo si hay orígenes (local y staging, para la app en Chrome); en producción la lista va vacía.
  if (deps.config.corsOrigins.length > 0) {
    app.use(
      "*",
      cors({
        origin: deps.config.corsOrigins,
        allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
        // Las que envía apps/mobile/src/lib/api.ts.
        allowHeaders: ["Authorization", "Content-Type", "X-Refresh-Token"],
      }),
    );
  }
  app.notFound(notFound);
  app.onError(onError(deps));
  registerSistemaRoutes(app, {
    settings: deps.settings,
    environment: deps.config.environment,
    errorReporter: deps.errorReporter,
  });
  registerIdentidadRoutes(app, {
    auth: deps.auth,
    events: deps.events,
    rateLimiter: deps.rateLimiter,
    // La URL pública de la API (AUTH_ORIGIN) es también la de la vuelta de Google.
    publicBaseUrl: deps.config.auth.origin.replace(/\/+$/, ""),
    profiles: deps.profiles,
    stateSecret: deps.config.auth.stateSecret,
    environment: deps.config.environment,
    ...(deps.now ? { now: deps.now } : {}),
  });
  registerPerfilRoutes(app, {
    repo: deps.profileRepository,
    auth: deps.auth,
    events: deps.events,
    logger: deps.logger,
    dataExport,
    ...(deps.now ? { now: deps.now } : {}),
  });
  // Después de perfil: el perfil lo crea su handler con el nombre real, y el de legal solo
  // lo resuelve (con pista vacía), así que no depende del orden pero así queda el nombre bueno.
  registerLegalRoutes(app, {
    repo: deps.acceptanceRepository,
    auth: deps.auth,
    events: deps.events,
    logger: deps.logger,
    dataExport,
    resolveProfileId: (authId) => deps.profiles(authId, { name: "" }),
    profileDeps: {
      repo: deps.profileRepository,
      ...(clock ? { now: () => new Date(clock()) } : {}),
    },
    ...(clock ? { now: clock } : {}),
  });
  registerLugaresRoutes(app, {
    geocoding: deps.geocoding,
    links: deps.mapLinks,
    estimator: deps.travelEstimator,
    rateLimiter: deps.rateLimiter,
    auth: deps.auth,
    profileDeps: {
      repo: deps.profileRepository,
      ...(clock ? { now: () => new Date(clock()) } : {}),
    },
  });
  const profileName = async (profileId: string) =>
    (await deps.profileRepository.findById(profileId))?.name ?? "";
  const newId = () => uuidv7(clock?.());
  const now = () => (clock ? new Date(clock()) : new Date());
  // `viajes` decide el acceso preguntando a `grupo` por este puerto; nunca lo importa.
  const membership = createTripMembership({
    repo: deps.groupRepository,
    profileName,
    newId,
    now,
  });
  // Los borrados de ficheros aguantan un fallo pasajero de R2 (3 intentos y, si no, se apuntan).
  const storage = withDeleteRetry(deps.fileStorage, {
    ...(deps.pendingDeletions ? { pending: deps.pendingDeletions } : {}),
  });
  const carteraCleanup = createCarteraCleanup({ repo: deps.bookingRepository, storage });
  const mediosCleanup = createMediosCleanup({
    repo: deps.photoRepository,
    videos: deps.videoRepository,
    memories: deps.memoryRepository,
    storage,
  });
  registerViajesRoutes(app, {
    repo: deps.tripRepository,
    membership,
    expenses: deps.tripExpenses ?? createTripExpenses(deps.expenseRepository),
    timeZones: deps.timeZones,
    estimator: deps.travelEstimator,
    auth: deps.auth,
    events: deps.events,
    dataExport,
    profileDeps: {
      repo: deps.profileRepository,
      ...(clock ? { now: () => new Date(clock()) } : {}),
    },
    ...(clock ? { now: () => new Date(clock()) } : {}),
  });
  // Después de `viajes`: su middleware de `/v1/viajes/*` ya deja la sesión y el perfil.
  registerGrupoRoutes(app, {
    repo: deps.groupRepository,
    trips: deps.tripRepository,
    membership,
    profileName,
    events: deps.events,
    dataExport,
    logger: deps.logger,
    deleteTrip: async (tripId) => {
      await deps.tripRepository.delete(tripId);
      // Un viaje que se borra al borrar una cuenta no pasa por `TripDeleted`: sus gastos, su
      // Cartera y sus fotos (filas y ficheros), aquí.
      await deps.expenseRepository.deleteTripData(tripId);
      await carteraCleanup.deleteTripData(tripId);
      await mediosCleanup.deleteTripData(tripId);
    },
    ownedTripIds: (profileId) => deps.tripRepository.listIdsByOwner(profileId),
    rateLimiter: deps.rateLimiter,
    auth: deps.auth,
    profileDeps: {
      repo: deps.profileRepository,
      ...(clock ? { now: () => new Date(clock()) } : {}),
    },
    inviteBaseUrl: deps.config.inviteBaseUrl,
    newId,
    newToken: () => newInvitationToken((n) => crypto.getRandomValues(new Uint8Array(n))),
    now,
  });
  // `gastos` pregunta por las personas y el viaje por este puerto; nunca importa `grupo` ni `viajes`.
  const tripParticipants: TripParticipants = {
    roleOf: (tripId, profileId) => membership.roleOf(tripId, profileId),
    list: async (tripId) =>
      (await membership.participantsOf(tripId)).map((p) => ({
        id: p.id,
        profileId: p.profileId,
        name: p.displayName,
        role: p.role,
        joinedAt: p.joinedAt,
        leftAt: p.leftAt,
      })),
    tripInfo: async (tripId) => {
      const trip = await deps.tripRepository.findById(tripId);
      return trip ? { name: trip.name, currency: trip.currency, timeZone: trip.timeZone } : null;
    },
    participantIdsOf: async (profileId) =>
      (await deps.groupRepository.listParticipationsOf(profileId)).map((p) => p.id),
  };
  // Después de `viajes`: sus rutas cuelgan de su middleware de sesión y perfil.
  registerGastosRoutes(app, {
    repo: deps.expenseRepository,
    participants: tripParticipants,
    rates: deps.exchangeRates,
    receiptOcr: deps.receiptOcr,
    receiptReadsPerDay: deps.config.receiptReadsPerDay,
    events: deps.events,
    dataExport,
    logger: deps.logger,
    rateLimiter: deps.rateLimiter,
    newId,
    now,
  });
  // `cartera` pregunta por las personas por este puerto; nunca importa `grupo` ni `viajes`.
  const tripMembers: TripMembers = {
    roleOf: (tripId, profileId) => membership.roleOf(tripId, profileId),
    namesOf: async (tripId) => {
      const names = new Map<string, string>();
      for (const p of await membership.participantsOf(tripId)) {
        if (p.profileId !== null) names.set(p.profileId, p.displayName);
      }
      return names;
    },
  };
  // Después de `viajes`: sus rutas cuelgan de su middleware de sesión y perfil.
  registerCarteraRoutes(app, {
    repo: deps.bookingRepository,
    members: tripMembers,
    storage,
    cleanup: carteraCleanup,
    events: deps.events,
    dataExport,
    logger: deps.logger,
    rateLimiter: deps.rateLimiter,
    newId,
    now,
  });
  // `medios` pregunta por las personas y el plan por este puerto; nunca importa `grupo` ni `viajes`.
  const photoTripMembers: PhotoTripMembers = {
    roleOf: (tripId, profileId) => tripMembers.roleOf(tripId, profileId),
    namesOf: (tripId) => tripMembers.namesOf(tripId),
    planOf: async (tripId) => {
      const trip = await deps.tripRepository.findById(tripId);
      if (!trip) return null;
      const stops = await deps.tripRepository.getStops(tripId);
      return { startDate: trip.startDate, endDate: trip.endDate, stopIds: stops.map((s) => s.id) };
    },
  };
  // Después de `viajes`: sus rutas cuelgan de su middleware de sesión y perfil.
  registerMediosRoutes(app, {
    repo: deps.photoRepository,
    videos: deps.videoRepository,
    memories: deps.memoryRepository,
    planMedia: deps.planMediaRepository,
    members: photoTripMembers,
    storage,
    cleanup: mediosCleanup,
    events: deps.events,
    dataExport,
    logger: deps.logger,
    errorReporter: deps.errorReporter,
    rateLimiter: deps.rateLimiter,
    newId,
    now,
  });
  // `planes` lee los ficheros de los planes y los nombres de los autores por puertos; nunca importa
  // `medios` ni `perfil`. La lectura pública no pasa por el middleware de `/v1/viajes/*`.
  const planMediaStore = createPlanMediaStore({
    repo: deps.photoRepository,
    videos: deps.videoRepository,
    memories: deps.memoryRepository,
    planMedia: deps.planMediaRepository,
    members: photoTripMembers,
    storage,
    errorReporter: deps.errorReporter,
    newId,
    now,
  });
  registerPlanesRoutes(app, {
    plans: deps.planRepository,
    search: deps.searchIndex,
    media: planMediaStore,
    saved: deps.savedPlans ?? noSavedPlans,
    authors: {
      nameOf: async (profileId) => (await deps.profileRepository.findById(profileId))?.name ?? null,
    },
    rateLimiter: deps.rateLimiter,
    auth: deps.auth,
    profileDeps: {
      repo: deps.profileRepository,
      ...(clock ? { now: () => new Date(clock()) } : {}),
    },
  });
  // Después de `grupo` y `viajes`: sus suscriptores van detrás de los de borrado de cuenta y viaje.
  registerNotificacionesRoutes(app, {
    repo: deps.notificationRepository,
    activeMembers: async (tripId) =>
      (await deps.groupRepository.listActiveParticipants(tripId))
        .filter((p) => p.profileId !== null && p.role !== "guest")
        .map((p) => p.profileId as string),
    profileName,
    events: deps.events,
    dataExport,
    logger: deps.logger,
    auth: deps.auth,
    profileDeps: {
      repo: deps.profileRepository,
      ...(clock ? { now: () => new Date(clock()) } : {}),
    },
    newId,
    now,
  });
  return app;
}
