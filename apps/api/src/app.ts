import { convert, crossRate, daysBetween, DomainError, MINOR_UNITS } from "@app/shared";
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
  addStopsFromPlan,
  createTripFromPlan,
  daysInTrip,
  loadTrip,
  registerViajesRoutes,
  type TripExpenses,
  type TripRepository,
} from "./modules/viajes/index.js";
import {
  createTripMembership,
  ANONYMOUS_MEMBER_NAME,
  newInvitationToken,
  registerGrupoRoutes,
  type GroupRepository,
} from "./modules/grupo/index.js";
import {
  createTripBudget,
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
  createUploadedMedia,
  createPlanMediaStore,
  createReviewMediaStore,
  createTripMediaSource,
  registerMediosRoutes,
  type PhotoRepository,
  type PhotoTripMembers,
  type MemoryRepository,
  type PlanMediaRepository,
  type VideoRepository,
} from "./modules/medios/index.js";
import {
  creatorRating,
  creatorStats,
  getPublicPlan,
  isReviewer,
  planFacts,
  planHasMedia,
  planStopName,
  plansUsedInTrip,
  registerPlanesAccountMedia,
  registerPlanesRoutes,
  removePlan,
  removePlanMedia,
  revokeBadge,
  type HiddenCreators,
  type ModerationDeps as PlanModerationDeps,
  type PublicPlanDeps,
  type PlanRepository,
  type SavedPlans,
  type SearchIndex,
  type StopToCopy,
  type TripBudget,
  type TripSource,
  type TripTarget,
} from "./modules/planes/index.js";
import {
  createListModeration,
  createPublicLists,
  createSavedPlans,
  registerGuardadosRoutes,
  type ListOwners,
  type PlanSource,
  type SavedRepository,
  type TripMembers as SavedTripMembers,
} from "./modules/guardados/index.js";
import {
  hiddenCreatorsOf,
  registerComunidadAccountMedia,
  registerComunidadRoutes,
  sendReviewPrompts,
  type EligibleTrip,
  type EndedPlanTrip,
  type EndedPlanTrips,
  type ModerationTargets,
  type ProfileLinks,
  type ReportRepository,
  type ReviewEligibility,
  type ReviewRepository,
} from "./modules/comunidad/index.js";
import {
  registerNotificacionesRoutes,
  type NotificationPreferences,
  type NotificationRepository,
} from "./modules/notificaciones/index.js";
import {
  registerCreatorRoutes,
  registerPerfilRoutes,
  type ProfileRepository,
} from "./modules/perfil/index.js";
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
  savedRepository: SavedRepository;
  reviewRepository: ReviewRepository;
  reportRepository: ReportRepository;
  /** Solo lo sustituyen los tests de `planes`; por defecto, lo implementa `guardados`. */
  savedPlans?: SavedPlans;
  /** Solo lo sustituyen los tests de `viajes`; por defecto, lo implementa `gastos` (`createTripExpenses`). */
  tripExpenses?: TripExpenses;
  /** Reloj en ms; solo lo sustituyen los tests. */
  now?: () => number;
};

/** Lo que hace el Worker sin petición, desde el handler `scheduled` (Cron Triggers). */
export type Jobs = {
  /** «¿Qué tal fue?»: devuelve cuántos avisos salieron. */
  sendReviewPrompts(now: Date): Promise<number>;
};

export function createApp(deps: AppDeps): OpenAPIHono {
  return createApi(deps).app;
}

/**
 * Raíz de composición: las rutas y los trabajos del cron comparten los mismos puertos y el mismo bus
 * (los suscriptores de `notificaciones` se registran una sola vez).
 */
export function createApi(deps: AppDeps): { app: OpenAPIHono; jobs: Jobs } {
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
        allowHeaders: ["Authorization", "Content-Type", "Idempotency-Key", "X-Refresh-Token"],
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
  // `planes` lee los ficheros de los planes y los nombres de los autores por puertos; nunca importa
  // `medios` ni `perfil`. La lectura pública no pasa por el middleware de `/v1/viajes/*`.
  const planMediaDeps = {
    repo: deps.photoRepository,
    videos: deps.videoRepository,
    memories: deps.memoryRepository,
    planMedia: deps.planMediaRepository,
    members: photoTripMembers,
    storage,
    errorReporter: deps.errorReporter,
    newId,
    now,
  };
  const planMediaStore = createPlanMediaStore(planMediaDeps);
  const reviewMediaStore = createReviewMediaStore(planMediaDeps);
  const uploadedMedia = createUploadedMedia({
    repo: deps.photoRepository,
    videos: deps.videoRepository,
  });
  // Borrar una cuenta quita sus fotos y vídeos de los planes de otras personas (spec §2.7.2). Va
  // antes que nadie escuche `AccountDeleted`: `planes` pregunta a `medios` qué subió la cuenta antes
  // de que `grupo` borre los viajes que se quedan sin nadie (con sus fotos) y de que `medios` olvide
  // quién subió cada una. El bus llama en orden de suscripción.
  registerPlanesAccountMedia({
    plans: deps.planRepository,
    search: deps.searchIndex,
    media: planMediaStore,
    uploaded: uploadedMedia,
    errorReporter: deps.errorReporter,
    events: deps.events,
    logger: deps.logger,
    now,
  });
  // Lo mismo con las copias de sus fotos del álbum en reseñas de otras personas.
  registerComunidadAccountMedia({
    repo: deps.reviewRepository,
    media: reviewMediaStore,
    uploaded: uploadedMedia,
    events: deps.events,
    logger: deps.logger,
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
      // Cartera, sus fotos y vídeos (filas y ficheros), sus recuerdos y las listas de grupo, aquí.
      await deps.expenseRepository.deleteTripData(tripId);
      await carteraCleanup.deleteTripData(tripId);
      await mediosCleanup.deleteTripData(tripId);
      // Las listas de grupo de ese viaje pasan a ser «Solo yo» de quien las creó.
      await deps.savedRepository.convertTripLists(tripId);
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
  // `planes` lee el itinerario de un viaje mío por este puerto; nunca importa `viajes` ni `grupo`.
  // Del viaje solo sale lo que el plan copia: nada de notas, reservas, gastos ni nombres del grupo.
  const tripSource: TripSource = {
    async readForPlan(profileId, tripId) {
      const role = await membership.roleOf(tripId, profileId);
      if (!role) throw new DomainError("NOT_FOUND", "No encontrado", 404);
      if (role !== "organizer") throw new DomainError("FORBIDDEN", "Sin permiso", 403);
      const trip = await deps.tripRepository.findById(tripId);
      if (!trip) throw new DomainError("NOT_FOUND", "No encontrado", 404);
      const stops = await deps.tripRepository.getStops(tripId);
      // El coste estimado se da en euros; los tipos solo se piden si alguna parada es de otra moneda.
      const needsRates = stops.some((s) => s.estimatedCost && s.estimatedCost.currency !== "EUR");
      const rates = needsRates
        ? await deps.exchangeRates.eurRatesOn(now().toISOString().slice(0, 10)).catch(() => null)
        : null;
      const toEur = (cost: (typeof stops)[number]["estimatedCost"]): number | null => {
        if (!cost) return null;
        if (cost.currency === "EUR") return cost.amountMinor / 100;
        if (!rates) return null;
        try {
          const minor = convert(
            cost.amountMinor,
            cost.currency,
            "EUR",
            crossRate(rates.rates, cost.currency, "EUR"),
          );
          return minor / 10 ** MINOR_UNITS.EUR;
        } catch (error) {
          // Sin tipo para esa moneda el precio queda sin poner: lo decide el autor.
          if (error instanceof DomainError && error.code === "RATES_UNAVAILABLE") return null;
          throw error;
        }
      };
      return {
        trip: {
          name: trip.name,
          destinationName: trip.destination.name,
          timeZone: trip.timeZone,
          startDate: trip.startDate,
          days: daysBetween(trip.startDate, trip.endDate) + 1,
        },
        stops: stops.map((s, i) => {
          // El traslado se guarda en la parada de llegada; el plan lo quiere en la de salida.
          const next = stops[i + 1];
          const travel = next && next.dayNumber === s.dayNumber ? next.travelFromPrevious : null;
          return {
            id: s.id,
            dayNumber: s.dayNumber,
            position: s.position,
            name: s.place.name,
            lat: s.place.lat,
            lng: s.place.lng,
            startTime: s.startTime,
            durationMinutes: s.durationMinutes,
            travelToNext: travel ? { mode: "a pie", minutes: travel.minutes } : null,
            estimatedCost: toEur(s.estimatedCost),
          };
        }),
        role,
      };
    },
    // Para la revisora de «Plan probado»: solo las fechas y el día de cada parada.
    async readForEvidence(tripId) {
      const trip = await deps.tripRepository.findById(tripId);
      if (!trip) return null;
      const stops = await deps.tripRepository.getStops(tripId);
      return {
        startDate: trip.startDate,
        endDate: trip.endDate,
        stops: stops.map((s) => ({ id: s.id, dayNumber: s.dayNumber })),
      };
    },
  };
  const tripBudget: TripBudget = createTripBudget({
    repo: deps.expenseRepository,
    participants: tripParticipants,
    rates: deps.exchangeRates,
    tripDays: async (tripId) => {
      const trip = await deps.tripRepository.findById(tripId);
      return trip ? daysBetween(trip.startDate, trip.endDate) + 1 : null;
    },
    now,
  });
  // `planes` mete un plan en un viaje por este puerto, con la API pública de `viajes`; nunca lee
  // sus tablas. Las paradas se copian en una sola transacción de `viajes`.
  const tripUseDeps = {
    repo: deps.tripRepository,
    membership,
    expenses: deps.tripExpenses ?? createTripExpenses(deps.expenseRepository),
    events: deps.events,
    timeZones: deps.timeZones,
    estimator: deps.travelEstimator,
    now,
  };
  const toNewStops = (day: StopToCopy[]) => ({
    stops: day.map((s) => ({
      place: {
        name: s.name,
        address: s.address,
        lat: s.lat,
        lng: s.lng,
        source: "search" as const,
        ref: null,
      },
      startTime: s.startTime,
      durationMinutes: s.durationMinutes,
      notes: s.notes,
      travelNote: s.travelNote,
      sourcePlan: { planId: s.source.planId, version: s.source.version, stopId: s.source.stopId },
    })),
  });
  const editableTripOf = async (trip: {
    id: string;
    name: string;
    startDate: string;
    endDate: string;
  }) => ({
    tripId: trip.id,
    name: trip.name,
    days: daysInTrip(trip),
    stops: (await deps.tripRepository.getStops(trip.id)).map((s) => ({
      lat: s.place.lat,
      lng: s.place.lng,
    })),
  });
  const tripTarget: TripTarget = {
    async editableTrips(profileId) {
      const roles = await membership.rolesOf(profileId);
      const editable = [...roles].filter(([, role]) => role === "organizer" || role === "traveler");
      const trips = await deps.tripRepository.listByIds(editable.map(([id]) => id));
      return Promise.all(trips.filter((t) => t.archivedAt === null).map(editableTripOf));
    },
    async getEditableTrip(profileId, tripId) {
      const { trip } = await loadTrip(tripUseDeps, profileId, tripId, "editPlan");
      return editableTripOf(trip);
    },
    addStops: (profileId, tripId, startDay, days, tripPlan) =>
      addStopsFromPlan(tripUseDeps, profileId, tripId, startDay, days.map(toNewStops), tripPlan),
    async createTrip(profileId, input) {
      const currency = (await deps.profileRepository.findById(profileId))?.currency ?? "EUR";
      return createTripFromPlan(tripUseDeps, profileId, {
        name: input.name,
        destination: {
          name: input.destinationName,
          address: null,
          lat: input.lat,
          lng: input.lng,
          source: "search",
          ref: null,
        },
        timeZone: input.timeZone,
        currency,
        startDate: input.startDate,
        days: input.days.map(toNewStops),
        plan: input.plan,
      });
    },
  };
  // `planes` pregunta a `guardados` si alguien guardó un plan, y `guardados` pide a `planes` la ficha
  // de un plan: los dos por puertos, sin que un módulo importe al otro.
  const savedPlans: SavedPlans =
    deps.savedPlans ?? createSavedPlans({ repo: deps.savedRepository });
  const authorNames = {
    nameOf: async (profileId: string) =>
      (await deps.profileRepository.findById(profileId))?.name ?? null,
    // El nombre y el enlace a la página de una persona con una sola lectura del perfil: su
    // `@usuario` solo con «Perfil público» encendido; sin enlace si borró la cuenta.
    profileOf: async (profileId: string) => {
      const found = await deps.profileRepository.findById(profileId);
      if (!found) return null;
      return {
        name: found.name,
        link: found.deletedAt
          ? null
          : {
              username: found.preferences.privacy.publicProfile ? found.username : null,
              profileId: found.id,
            },
      };
    },
  };
  const profileLinks: ProfileLinks = {
    linkOf: async (profileId) => (await authorNames.profileOf(profileId))?.link ?? null,
  };
  // `planes` deja fuera de la lista y la búsqueda los creadores que oculta quien mira; los sabe
  // `comunidad`, por este puerto.
  const hiddenCreators: HiddenCreators = {
    of: (profileId) => hiddenCreatorsOf({ repo: deps.reviewRepository }, profileId),
  };
  registerPlanesRoutes(app, {
    tripUse: tripTarget,
    tripAuthors: {
      anonymizePlanAuthor: (planIds) =>
        deps.tripRepository.anonymizeSourcePlanAuthor(planIds, ANONYMOUS_MEMBER_NAME),
    },
    dataExport,
    logger: deps.logger,
    plans: deps.planRepository,
    search: deps.searchIndex,
    media: planMediaStore,
    trips: tripSource,
    budget: tripBudget,
    tripMedia: createTripMediaSource(planMediaDeps),
    errorReporter: deps.errorReporter,
    events: deps.events,
    newId,
    now,
    saved: savedPlans,
    authors: authorNames,
    hidden: hiddenCreators,
    rateLimiter: deps.rateLimiter,
    auth: deps.auth,
    profileDeps: {
      repo: deps.profileRepository,
      ...(clock ? { now: () => new Date(clock()) } : {}),
    },
  });
  const publicPlanDeps: PublicPlanDeps = {
    plans: deps.planRepository,
    search: deps.searchIndex,
    media: planMediaStore,
    saved: savedPlans,
    authors: authorNames,
    hidden: hiddenCreators,
  };
  // `guardados` lee la ficha de un plan tal como la ve cada persona; nunca importa `planes`.
  const planSource: PlanSource = {
    async get(viewer, planId) {
      try {
        const plan = await getPublicPlan(publicPlanDeps, viewer, planId);
        return {
          summary: {
            id: plan.id,
            title: plan.title,
            city: plan.city,
            country: plan.country,
            days: plan.days,
            stops: plan.stops,
            categories: plan.categories,
            author: plan.author,
            uses: plan.uses,
            cover: plan.cover,
            featured: plan.featured,
            verified: plan.verified,
            rating: plan.rating,
          },
          stops: plan.itinerary.flatMap((d) =>
            d.stops.map((s) => ({
              id: s.id,
              originStopId: s.originStopId,
              name: s.name,
              kind: s.kind,
              neighborhood: s.neighborhood,
              lat: s.lat,
              lng: s.lng,
            })),
          ),
        };
      } catch (error) {
        if (error instanceof DomainError && error.status === 404) return null;
        throw error;
      }
    },
  };
  // `guardados` pregunta por los miembros de un viaje por este puerto; nunca importa `grupo`.
  const savedTripMembers: SavedTripMembers = {
    isMember: async (tripId, profileId) => (await membership.roleOf(tripId, profileId)) !== null,
    tripIdsOf: (profileId) => membership.tripIdsOf(profileId),
  };
  // `guardados` sabe por este puerto el nombre de la dueña de una lista y si tiene «Perfil público»
  // (su `@usuario` solo sale entonces); nunca importa `perfil` para leerlo.
  const listOwners: ListOwners = {
    async of(profileId) {
      const found = await authorNames.profileOf(profileId);
      return found?.link ? { name: found.name, username: found.link.username } : null;
    },
  };
  registerGuardadosRoutes(app, {
    repo: deps.savedRepository,
    members: savedTripMembers,
    plans: planSource,
    owners: listOwners,
    rateLimiter: deps.rateLimiter,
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
  // `comunidad` sabe quién viajó con un plan por este puerto: los viajes de la persona (también de
  // los que salió) que usaron el plan, con sus fechas y su rol. Nunca importa `planes`, `viajes`
  // ni `grupo`; la regla de quién reseña la aplica `comunidad`.
  const reviewEligibility: ReviewEligibility = {
    async tripsFor(profileId, planId) {
      const out: EligibleTrip[] = [];
      for (const p of await deps.groupRepository.listParticipationsOf(profileId)) {
        const used = await plansUsedInTrip({ plans: deps.planRepository }, p.tripId);
        if (!used.includes(planId)) continue;
        const trip = await deps.tripRepository.findById(p.tripId);
        if (!trip) continue;
        // La versión del plan que copió el viaje: la más alta de sus paradas que salen de él.
        const versions = (await deps.tripRepository.getStops(trip.id)).flatMap((s) =>
          s.sourcePlan?.planId === planId ? [s.sourcePlan.version] : [],
        );
        out.push({
          tripId: trip.id,
          startDate: trip.startDate,
          endDate: trip.endDate,
          timeZone: trip.timeZone,
          role: p.role,
          leftAt: p.leftAt?.toISOString() ?? null,
          planVersion: versions.length > 0 ? Math.max(...versions) : null,
        });
      }
      return out;
    },
  };
  // La bandeja de moderación de `comunidad` actúa sobre planes y listas por este puerto: cada
  // acción la hace su módulo dueño (`planes` retira planes, fotos e insignias; `guardados`, listas).
  const planModeration: PlanModerationDeps = {
    plans: deps.planRepository,
    search: deps.searchIndex,
    media: planMediaStore,
    errorReporter: deps.errorReporter,
    now,
  };
  const listModeration = createListModeration({ repo: deps.savedRepository, now });
  const moderationTargets: ModerationTargets = {
    async describe(target) {
      if (target.targetType === "list") {
        const list = await listModeration.facts(target.targetId);
        return list
          ? { authorProfileId: list.ownerProfileId, title: list.name, visible: list.visible }
          : null;
      }
      const planId = target.targetType === "plan" ? target.targetId : target.planId;
      if (planId === null) return null;
      const facts = await planFacts({ plans: deps.planRepository }, planId);
      if (!facts) return null;
      const visible =
        facts.visible &&
        (target.targetType === "plan" ||
          (await planHasMedia(publicPlanDeps, planId, target.targetId)));
      return { authorProfileId: facts.authorProfileId, title: facts.title, visible };
    },
    hidePlan: (planId, reason) => removePlan(planModeration, planId, reason),
    hidePlanMedia: (planId, mediaId, reason) =>
      removePlanMedia(planModeration, planId, mediaId, reason),
    revokeBadge: (planId) => revokeBadge(planModeration, planId),
    async hideList(listId) {
      const list = await listModeration.hide(listId);
      return list ? { authorProfileId: list.ownerProfileId, title: list.name } : null;
    },
  };
  registerComunidadRoutes(app, {
    repo: deps.reviewRepository,
    reports: deps.reportRepository,
    targets: moderationTargets,
    reviewers: { isReviewer: (profileId) => isReviewer({ plans: deps.planRepository }, profileId) },
    stops: {
      nameOf: (planId, stopId) => planStopName({ plans: deps.planRepository }, planId, stopId),
    },
    eligibility: reviewEligibility,
    plans: { of: (planId) => planFacts({ plans: deps.planRepository }, planId) },
    media: reviewMediaStore,
    authors: authorNames,
    links: profileLinks,
    events: deps.events,
    dataExport,
    logger: deps.logger,
    rateLimiter: deps.rateLimiter,
    auth: deps.auth,
    profileDeps: {
      repo: deps.profileRepository,
      ...(clock ? { now: () => new Date(clock()) } : {}),
    },
    newId,
    now,
  });
  // La página del creador junta `planes` (tarjetas, números, nota), `guardados` (listas públicas) y
  // `comunidad` (si quien mira lo ocultó), por puertos: `perfil` no importa ninguno.
  registerCreatorRoutes(app, {
    repo: deps.profileRepository,
    stats: { of: (profileId) => creatorStats(publicPlanDeps, profileId) },
    rating: { of: (profileId) => creatorRating({ plans: deps.planRepository }, profileId) },
    lists: createPublicLists({ repo: deps.savedRepository, plans: planSource }),
    hidden: hiddenCreators,
    auth: deps.auth,
    rateLimiter: deps.rateLimiter,
    ...(deps.now ? { now: deps.now } : {}),
  });
  // `notificaciones` consulta por este puerto si alguien quiere un tipo de aviso; nunca lee `perfil`.
  const notificationPreferences: NotificationPreferences = {
    async allows(profileId, preference) {
      const found = await deps.profileRepository.findById(profileId);
      return found !== null && !found.deletedAt && found.preferences.notifications[preference];
    },
  };
  // Después de `grupo` y `viajes`: sus suscriptores van detrás de los de borrado de cuenta y viaje.
  registerNotificacionesRoutes(app, {
    preferences: notificationPreferences,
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
  // «¿Qué tal fue?» sabe por este puerto qué viajes con plan acabaron: `viajes` da las fechas y la zona,
  // `planes` los planes usados (`plan_uses`) y `grupo` los miembros con cuenta, también los que
  // salieron. Quién recibe el aviso lo decide `comunidad` con `canReview`.
  const endedPlanTrips: EndedPlanTrips = {
    async since(fromDate, untilDate) {
      const out: EndedPlanTrip[] = [];
      for (const trip of await deps.tripRepository.listEndingBetween(fromDate, untilDate)) {
        const planIds = await plansUsedInTrip({ plans: deps.planRepository }, trip.id);
        if (planIds.length === 0) continue;
        const members = (await deps.groupRepository.listParticipants(trip.id)).flatMap((p) =>
          p.profileId === null
            ? []
            : [{ profileId: p.profileId, role: p.role, leftAt: p.leftAt?.toISOString() ?? null }],
        );
        for (const planId of planIds) {
          out.push({
            tripId: trip.id,
            planId,
            startDate: trip.startDate,
            endDate: trip.endDate,
            timeZone: trip.timeZone,
            members,
          });
        }
      }
      return out;
    },
  };
  const jobs: Jobs = {
    sendReviewPrompts: (at) =>
      sendReviewPrompts(
        {
          endedTrips: endedPlanTrips,
          plans: { of: (planId) => planFacts({ plans: deps.planRepository }, planId) },
          repo: deps.reviewRepository,
          events: deps.events,
        },
        at,
      ),
  };
  return { app, jobs };
}
