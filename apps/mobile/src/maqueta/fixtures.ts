import type {
  AppNotification,
  Invitation,
  Place,
  Profile,
  Session,
  Stop,
  Travel,
  Traveler,
  Trip,
} from "./types";
import { PreferencesSchema } from "@app/contracts/schemas";

// Datos de ejemplo de la maqueta (solo desarrollo web). Imitan los bocetos, no los copian.
// Los ids son fijos para que las rutas de `comparar.json` sean estables; las fechas se calculan
// desde «hoy» al arrancar, nunca son fijas.

export const TRIP_IDS = {
  kioto: "b1000000-0000-4000-8000-000000000001",
  lisboa: "b1000000-0000-4000-8000-000000000002",
  oporto: "b1000000-0000-4000-8000-000000000003",
  archivado: "b1000000-0000-4000-8000-000000000004",
  largo: "b1000000-0000-4000-8000-000000000005",
} as const;

/** Paradas del día de hoy de Kioto, en orden. */
export const KIOTO_STOP_IDS = [
  "c1000000-0000-4000-8000-000000000001",
  "c1000000-0000-4000-8000-000000000002",
  "c1000000-0000-4000-8000-000000000003",
  "c1000000-0000-4000-8000-000000000004",
  "c1000000-0000-4000-8000-000000000005",
] as const;
/** Paradas de ayer (día 1) de Kioto. */
export const KIOTO_DAY1_STOP_IDS = [
  "c1000000-0000-4000-8000-000000000011",
  "c1000000-0000-4000-8000-000000000012",
] as const;
/** Parada con dirección de 120 caracteres, en el viaje de nombre largo. */
export const LONG_STOP_ID = "c1000000-0000-4000-8000-000000000021";

export const USER_ID = "a1000000-0000-4000-8000-000000000001";

/** 60 caracteres justos (punto 2 de la revisión). */
export const LONG_TRIP_NAME = "Escapada larga por los templos, jardines y mercados de Kioto";
export const LONG_ADDRESS =
  "Calle de las Cuatro Estaciones del Camino Antiguo de Peregrinos, barrio histórico de Higashiyama, Shimogyo, Kioto, Japón";

export const KYOTO_PLACES = {
  fushimi: place(
    "Fushimi Inari-taisha",
    "68 Fukakusa Yabunouchicho, Fushimi Ward, Kioto",
    34.9671,
    135.7727,
  ),
  kinkakuji: place("Kinkaku-ji", "1 Kinkakujicho, Kita Ward, Kioto", 35.0394, 135.7292),
  nishiki: place("Mercado Nishiki", "Nishikikoji Dori, Nakagyo Ward, Kioto", 35.005, 135.7649),
  kiyomizu: place("Kiyomizu-dera", "294 Kiyomizu, Higashiyama Ward, Kioto", 34.9949, 135.785),
  gion: place("Gion", "Gionmachi Minamigawa, Higashiyama Ward, Kioto", 35.0037, 135.7756),
  arashiyama: place(
    "Bosque de bambú de Arashiyama",
    "Sagaogurayama, Ukyo Ward, Kioto",
    35.017,
    135.6713,
  ),
} as const;

function place(name: string, address: string | null, lat: number, lng: number): Place {
  return { name, address, lat, lng, source: "search", ref: null };
}

export const ESTIMATOR = "maqueta";

/** Traslado a pie de ejemplo (aproximado por distancia en línea recta). */
export function travelBetween(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number },
): Travel {
  const dLat = (to.lat - from.lat) * 111_000;
  const dLng = (to.lng - from.lng) * 91_000;
  const distanceMeters = Math.round(Math.hypot(dLat, dLng) * 1.25);
  return {
    distanceMeters,
    minutes: Math.max(1, Math.round(distanceMeters / 80)),
    mode: "walk",
    estimator: ESTIMATOR,
  };
}

const DAY_MS = 86_400_000;

/** `YYYY-MM-DD` de hoy en la zona dada. */
export function todayIn(timeZone: string, now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

type StopSeed = {
  id: string;
  place: Place;
  startTime: string | null;
  durationMinutes: number | null;
  notes?: string | null;
  cost?: number | null;
};

function buildStops(dayNumber: number, seeds: StopSeed[]): Stop[] {
  return seeds.map((seed, position) => {
    const previous = position === 0 ? undefined : seeds[position - 1];
    return {
      id: seed.id,
      dayNumber,
      position,
      place: seed.place,
      startTime: seed.startTime,
      durationMinutes: seed.durationMinutes,
      estimatedCost:
        seed.cost == null ? null : { amountMinor: seed.cost, currency: "JPY" as const },
      notes: seed.notes ?? null,
      travelFromPrevious: previous === undefined ? null : travelBetween(previous.place, seed.place),
      travelNote: null,
      sourcePlan: null,
    };
  });
}

type TripSeed = {
  id: string;
  name: string;
  destination: Place;
  timeZone: string;
  startDate: string;
  endDate: string;
  archived: boolean;
  stopsByDay: Record<number, StopSeed[]>;
};

export type TripRecord = Trip;

/** Días del viaje con sus paradas; los días sin paradas quedan vacíos. */
export function buildTrip(seed: TripSeed, now: Date = new Date()): Trip {
  const dayCount =
    Math.round(
      (Date.parse(`${seed.endDate}T00:00:00Z`) - Date.parse(`${seed.startDate}T00:00:00Z`)) /
        DAY_MS,
    ) + 1;
  const days = Array.from({ length: dayCount }, (_, index) => ({
    dayNumber: index + 1,
    date: addDays(seed.startDate, index),
    stops: buildStops(index + 1, seed.stopsByDay[index + 1] ?? []),
  }));
  const today = todayIn(seed.timeZone, now);
  const status = seed.endDate < today ? "past" : seed.startDate > today ? "upcoming" : "ongoing";
  return {
    id: seed.id,
    name: seed.name,
    destination: seed.destination,
    timeZone: seed.timeZone,
    startDate: seed.startDate,
    endDate: seed.endDate,
    status,
    archived: seed.archived,
    dayCount,
    stopCount: days.reduce((sum, day) => sum + day.stops.length, 0),
    myRole: "organizer",
    currency: "EUR",
    plan: null,
    days,
  } satisfies Trip;
}

export function fixtureTrips(now: Date = new Date()): Trip[] {
  // El viaje de Kioto salió de un plan: su ficha enseña «<plan> · Plan de <autor>».
  const fromPlan = (trip: Trip): Trip => ({
    ...trip,
    plan: {
      planId: "f6a00000-0000-4000-8000-000000000002",
      title: "Kioto en 4 días",
      authorName: "Marta R.",
    },
    days: trip.days.map((day) => ({
      ...day,
      stops: day.stops.map((stop) => ({
        ...stop,
        sourcePlan: {
          planId: "f6a00000-0000-4000-8000-000000000002",
          version: 1,
          stopId: stop.id,
        },
      })),
    })),
  });
  const [kioto, ...others] = builtTrips(now);
  return kioto === undefined ? others : [fromPlan(kioto), ...others];
}

function builtTrips(now: Date): Trip[] {
  const tokyo = todayIn("Asia/Tokyo", now);
  const kyoto = KYOTO_PLACES;
  const [s1, s2, s3, s4, s5] = KIOTO_STOP_IDS;
  const [y1, y2] = KIOTO_DAY1_STOP_IDS;
  return [
    buildTrip(
      {
        id: TRIP_IDS.kioto,
        name: "Kioto",
        destination: place("Kioto", "Prefectura de Kioto, Japón", 35.0116, 135.7681),
        timeZone: "Asia/Tokyo",
        startDate: addDays(tokyo, -1),
        endDate: addDays(tokyo, 2),
        archived: false,
        stopsByDay: {
          1: [
            { id: y1, place: kyoto.arashiyama, startTime: "10:00", durationMinutes: 120 },
            { id: y2, place: kyoto.gion, startTime: "18:30", durationMinutes: 90 },
          ],
          2: [
            {
              id: s1,
              place: kyoto.fushimi,
              startTime: "08:30",
              durationMinutes: 90,
              notes: "Subir antes de que lleguen los grupos.",
            },
            { id: s2, place: kyoto.kinkakuji, startTime: "11:00", durationMinutes: 60, cost: 500 },
            { id: s3, place: kyoto.nishiki, startTime: "13:00", durationMinutes: 75, cost: 2500 },
            { id: s4, place: kyoto.kiyomizu, startTime: "16:00", durationMinutes: 90, cost: 400 },
            { id: s5, place: kyoto.gion, startTime: "19:00", durationMinutes: 120 },
          ],
        },
      },
      now,
    ),
    buildTrip(
      {
        id: TRIP_IDS.lisboa,
        name: "Lisboa",
        destination: place("Lisboa", "Lisboa, Portugal", 38.7223, -9.1393),
        timeZone: "Europe/Lisbon",
        startDate: addDays(todayIn("Europe/Lisbon", now), 58),
        endDate: addDays(todayIn("Europe/Lisbon", now), 62),
        archived: false,
        stopsByDay: {},
      },
      now,
    ),
    buildTrip(
      {
        id: TRIP_IDS.oporto,
        name: "Oporto",
        destination: place("Oporto", "Oporto, Portugal", 41.1579, -8.6291),
        timeZone: "Europe/Lisbon",
        startDate: addDays(todayIn("Europe/Lisbon", now), -40),
        endDate: addDays(todayIn("Europe/Lisbon", now), -37),
        archived: false,
        stopsByDay: {
          1: [
            {
              id: "c1000000-0000-4000-8000-000000000031",
              place: place("Librería Lello", "R. das Carmelitas 144, Oporto", 41.1469, -8.6149),
              startTime: "10:00",
              durationMinutes: 60,
            },
          ],
        },
      },
      now,
    ),
    buildTrip(
      {
        id: TRIP_IDS.archivado,
        name: "Roma",
        destination: place("Roma", "Roma, Italia", 41.9028, 12.4964),
        timeZone: "Europe/Rome",
        startDate: addDays(todayIn("Europe/Rome", now), -200),
        endDate: addDays(todayIn("Europe/Rome", now), -196),
        archived: true,
        stopsByDay: {},
      },
      now,
    ),
    buildTrip(
      {
        id: TRIP_IDS.largo,
        name: LONG_TRIP_NAME,
        destination: place("Kioto", "Prefectura de Kioto, Japón", 35.0116, 135.7681),
        timeZone: "Asia/Tokyo",
        startDate: addDays(tokyo, 20),
        endDate: addDays(tokyo, 22),
        archived: false,
        stopsByDay: {
          1: [
            {
              id: LONG_STOP_ID,
              place: place(
                "Casa de té tradicional Ichiriki Ochaya",
                LONG_ADDRESS,
                35.0036,
                135.7747,
              ),
              startTime: "12:00",
              durationMinutes: 90,
            },
          ],
        },
      },
      now,
    ),
  ];
}

export function fixtureProfile(now: Date = new Date()): Profile {
  return {
    id: USER_ID,
    username: "marta.ruiz",
    name: "Marta Ruiz",
    email: "marta.ruiz@example.com",
    bio: "Viajera de fin de semana y de mochila larga.",
    city: "Madrid",
    language: "es",
    currency: "EUR",
    onboardingCompleted: true,
    preferences: PreferencesSchema.parse({}),
    createdAt: now.toISOString(),
  };
}

export function fixtureSession(now: Date = new Date()): Session {
  return {
    accessToken: "maqueta-access",
    accessTokenExpiresAt: new Date(now.getTime() + 365 * DAY_MS).toISOString(),
    refreshToken: "maqueta-refresh",
    user: { id: USER_ID, emailVerified: true },
    isNewUser: false,
  };
}

/** Resultados fijos de `lugares`, siempre en Kioto. */
export const KYOTO_SEARCH_RESULTS: Place[] = [
  KYOTO_PLACES.fushimi,
  KYOTO_PLACES.kiyomizu,
  KYOTO_PLACES.nishiki,
  KYOTO_PLACES.gion,
];

/** URL base de los enlaces de invitación en local (`INVITE_BASE_URL`). */
export const INVITE_BASE_URL = "http://localhost:8788";

/** Grupo de un viaje en la maqueta: miembros, invitaciones personales pendientes y enlace. */
export type GroupRecord = {
  members: Traveler[];
  pending: Invitation[];
  link: Invitation | null;
};

export const PARTICIPANT_IDS = {
  yo: "e1000000-0000-4000-8000-000000000001",
  ana: "e1000000-0000-4000-8000-000000000002",
  luis: "e1000000-0000-4000-8000-000000000003",
} as const;
export const INVITATION_IDS = {
  enlace: "f1000000-0000-4000-8000-000000000001",
  carlos: "f1000000-0000-4000-8000-000000000002",
} as const;

/** Tú como organizador: el único miembro de un viaje recién creado. */
export function organizerOnly(name: string, participantId: string): Traveler {
  return {
    participantId,
    name,
    role: "organizer",
    isMe: true,
    contact: null,
    claimedFromName: null,
  };
}

/**
 * Invitaciones recibidas de ejemplo (`/invitacion/<token>`): la válida es el enlace general de
 * Kioto; la caducada responde 410 y la desconocida 404. 22 caracteres, como los de verdad.
 */
export const INVITATION_TOKENS = {
  valida: "k7x2Qm9LpA3vR8sT1wYz0B",
  caducada: "caducadaQm9LpA3vR8sT1w",
  desconocida: "desconocidaQm9LpA3vR8s",
} as const;

/** Quien invita en la vista previa de la maqueta (nombre de pila, como la API). */
export const INVITER_FIRST_NAME = "Juanma";

export function invitationUrl(token: string): string {
  return `${INVITE_BASE_URL}/i/${token}`;
}

/**
 * Kioto tiene el grupo del boceto 44: tú (organizadora), una viajera, una persona sin cuenta y
 * una invitación personal pendiente, además del enlace general. Los demás viajes, solo tú.
 */
export function fixtureGroups(now: Date = new Date()): Map<string, GroupRecord> {
  const me = fixtureProfile(now).name;
  const expiresAt = new Date(now.getTime() + 7 * DAY_MS).toISOString();
  const groups = new Map<string, GroupRecord>();
  for (const id of Object.values(TRIP_IDS)) {
    groups.set(id, { members: [organizerOnly(me, PARTICIPANT_IDS.yo)], pending: [], link: null });
  }
  groups.set(TRIP_IDS.kioto, {
    members: [
      organizerOnly(me, PARTICIPANT_IDS.yo),
      {
        participantId: PARTICIPANT_IDS.ana,
        name: "Ana",
        role: "traveler",
        isMe: false,
        contact: null,
        claimedFromName: null,
      },
      {
        participantId: PARTICIPANT_IDS.luis,
        name: "Luis",
        role: "guest",
        isMe: false,
        contact: null,
        claimedFromName: null,
      },
    ],
    pending: [
      {
        id: INVITATION_IDS.carlos,
        kind: "personal",
        role: "traveler",
        inviteeName: "Carlos",
        url: invitationUrl("Carlos7Hf2Kd9Lm3Np5Qr8"),
        expiresAt,
      },
    ],
    link: {
      id: INVITATION_IDS.enlace,
      kind: "link",
      role: "traveler",
      inviteeName: null,
      url: invitationUrl(INVITATION_TOKENS.valida),
      expiresAt,
    },
  });
  return groups;
}

const HOUR_MS = 3_600_000;

/**
 * Avisos de ejemplo (boceto 39, solo con avisos del grupo): dos sin leer de Kioto y otros ya
 * leídos (con los avisos de gastos y de una ficha ocupada), uno de un viaje eliminado (no lleva a ningún sitio).
 */
export function fixtureNotifications(now: Date = new Date()): AppNotification[] {
  const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
  const id = (n: number) => `a2000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const base = {
    tripId: TRIP_IDS.kioto,
    planId: null,
    tripName: "Kioto",
    role: null,
    detail: null,
  };
  return [
    {
      ...base,
      id: id(1),
      type: "member_joined",
      actorName: "Ana",
      createdAt: ago(20 * 60_000),
      read: false,
    },
    {
      ...base,
      id: id(2),
      type: "plan_changed",
      actorName: "Ana",
      createdAt: ago(2 * HOUR_MS),
      read: false,
    },
    {
      ...base,
      id: id(3),
      type: "invitation_declined",
      actorName: "Carlos",
      createdAt: ago(DAY_MS),
      read: true,
    },
    {
      ...base,
      id: id(7),
      type: "expense_added",
      actorName: "Ana",
      detail: {
        text: "Cena en Pontocho",
        amount: { amountMinor: 3500, currency: "EUR" },
        count: 1,
        subjectName: null,
        kind: null,
        stopId: null,
        note: null,
      },
      createdAt: ago(DAY_MS + 2 * 60_000),
      read: true,
    },
    {
      ...base,
      id: id(8),
      type: "payment_reminder",
      actorName: "Luis",
      detail: {
        text: null,
        amount: { amountMinor: 913, currency: "EUR" },
        count: null,
        subjectName: "Luis",
        kind: null,
        stopId: null,
        note: null,
      },
      createdAt: ago(DAY_MS + 30 * 60_000),
      read: true,
    },
    {
      ...base,
      id: id(9),
      type: "guest_claimed",
      actorName: "Marta",
      detail: {
        text: null,
        amount: null,
        count: null,
        subjectName: "Luis",
        kind: null,
        stopId: null,
        note: null,
      },
      createdAt: ago(DAY_MS + 45 * 60_000),
      read: true,
    },
    {
      ...base,
      id: id(4),
      type: "member_left",
      tripId: TRIP_IDS.oporto,
      tripName: "Oporto",
      actorName: "Pablo",
      createdAt: ago(DAY_MS + HOUR_MS),
      read: true,
    },
    {
      ...base,
      id: id(5),
      type: "trip_deleted",
      tripId: null,
      tripName: "Fin de semana en Sevilla",
      actorName: "Ana",
      createdAt: ago(2 * DAY_MS),
      read: true,
    },
    {
      ...base,
      id: id(6),
      type: "organizer_changed",
      tripId: TRIP_IDS.lisboa,
      tripName: "Lisboa",
      actorName: null,
      createdAt: ago(3 * DAY_MS),
      read: true,
    },
    // Comunidad (6b): una reseña nueva y un aviso de cambio en mi plan de Lisboa, y «¿Qué tal fue?»
    // de Kioto.
    {
      ...base,
      id: id(10),
      type: "review_created",
      tripId: null,
      planId: "f6a00000-0000-4000-8000-000000000001",
      tripName: "Lisboa",
      actorName: "Lucía F.",
      createdAt: ago(3 * DAY_MS + HOUR_MS),
      read: true,
    },
    {
      ...base,
      id: id(12),
      type: "stop_notice",
      tripId: null,
      planId: "f6a00000-0000-4000-8000-000000000001",
      tripName: "Lisboa",
      actorName: null,
      detail: {
        text: "Mosteiro dos Jerónimos",
        amount: null,
        count: null,
        subjectName: null,
        kind: "hours",
        stopId: "f6b00000-0001-4000-8000-000000000101",
        note: "Ahora abre a las 10",
      },
      createdAt: ago(3 * DAY_MS + 2 * HOUR_MS),
      read: true,
    },
    {
      ...base,
      id: id(11),
      type: "review_prompt",
      planId: "f6a00000-0000-4000-8000-000000000002",
      actorName: null,
      createdAt: ago(4 * DAY_MS),
      read: true,
    },
  ];
}
