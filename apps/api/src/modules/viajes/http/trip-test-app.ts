import { createApp } from "../../../app.js";
import { testConfig, testIdentidad } from "../../../test-support.js";
import { InMemorySettingsRepository } from "../../sistema/index.js";
import type { TripExpenses } from "../application/trip-expenses.js";
import type { Stop } from "../domain/trip.js";

export const PASSWORD = "clave-segura-1";
export const DOCS = ["terminos-uso@2026-12-19", "privacidad@2026-12-19", "mayoria-edad@2026-12-19"];

export const KYOTO = {
  name: "Kioto",
  address: "Japón",
  lat: 35.0116,
  lng: 135.7681,
  source: "search",
  ref: null,
} as const;
export const MADRID = { ...KYOTO, name: "Madrid", address: "España", lat: 40.4168, lng: -3.7038 };

export const TRIP = {
  name: "Japón",
  destination: KYOTO,
  startDate: "2026-10-14",
  endDate: "2026-10-17",
};

export function setup(nowIso = "2026-09-01T10:00:00Z", tripExpenses?: TripExpenses) {
  const identidad = testIdentidad();
  identidad.clock.now = Date.parse(nowIso);
  const app = createApp({
    config: testConfig(),
    settings: new InMemorySettingsRepository("0.1.0"),
    errorReporter: { capture() {} },
    logger: { info() {}, error() {} },
    auth: identidad.auth,
    events: identidad.events,
    rateLimiter: identidad.rateLimiter,
    profiles: identidad.profiles,
    profileRepository: identidad.profileRepository,
    acceptanceRepository: identidad.acceptanceRepository,
    geocoding: identidad.geocoding,
    mapLinks: identidad.mapLinks,
    travelEstimator: identidad.travelEstimator,
    tripRepository: identidad.tripRepository,
    groupRepository: identidad.groupRepository,
    notificationRepository: identidad.notificationRepository,
    expenseRepository: identidad.expenseRepository,
    exchangeRates: identidad.exchangeRates,
    receiptOcr: identidad.receiptOcr,
    timeZones: identidad.timeZones,
    bookingRepository: identidad.bookingRepository,
    photoRepository: identidad.photoRepository,
    videoRepository: identidad.videoRepository,
    memoryRepository: identidad.memoryRepository,
    planMediaRepository: identidad.planMediaRepository,
    planRepository: identidad.planRepository,
    searchIndex: identidad.searchIndex,
    savedRepository: identidad.savedRepository,
    reviewRepository: identidad.reviewRepository,
    reportRepository: identidad.reportRepository,
    fileStorage: identidad.fileStorage,
    ...(tripExpenses ? { tripExpenses } : {}),
    now: () => identidad.clock.now,
  });

  const call = async (method: string, path: string, token?: string, body?: unknown) =>
    await app.request(path, {
      method,
      headers: {
        "cf-connecting-ip": "203.0.113.7",
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });

  /** Una persona con perfil: devuelve su token y su id de perfil. */
  async function person(email: string, name: string) {
    await call("POST", "/v1/identidad/registro", undefined, {
      name,
      email,
      password: PASSWORD,
      acceptedDocuments: DOCS,
    });
    await call("POST", "/v1/identidad/verificar", undefined, {
      email,
      code: identidad.auth.readCode(email),
    });
    const session = await identidad.auth.signIn(email, PASSWORD);
    if (!session.ok) throw new Error("signIn falló");
    const me = await call("GET", "/v1/perfil/yo", session.value.accessToken);
    const profile = await me.json<{ id: string }>();
    return { token: session.value.accessToken, profileId: profile.id };
  }

  /** Paradas sembradas directamente en el repositorio (atajo para tests que no pasan por las rutas de paradas). */
  async function seedStop(tripId: string, dayNumber: number, position = 0) {
    const stop: Stop = {
      id: crypto.randomUUID(),
      tripId,
      dayNumber,
      position,
      place: { ...KYOTO, name: "Fushimi Inari", address: null, source: "map" },
      startTime: null,
      durationMinutes: null,
      estimatedCost: null,
      notes: null,
      travelFromPrevious: null,
      travelNote: null,
      sourcePlan: null,
      createdAt: new Date(identidad.clock.now),
      updatedAt: new Date(identidad.clock.now),
    };
    await identidad.tripRepository.replaceDayStops(tripId, [dayNumber], [stop]);
    return stop;
  }

  return { app, call, person, seedStop, ...identidad };
}

export const errorBody = async (res: Response) =>
  await res.json<{ error: { code: string; details?: Record<string, unknown> } }>();
