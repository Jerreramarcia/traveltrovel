// Regresión: la app armada como en producción (un `createDb` por petición, con `max: 1`, y todos
// los repositorios Drizzle sobre él). Si un caso de uso consulta la base fuera de la transacción
// que tiene abierta, la única conexión está reservada y la petición se queda colgada: aquí cada
// petición tiene un tiempo máximo para que eso falle enseguida en vez de esperar para siempre.
import {
  DataExportSchema,
  DraftSchema,
  MyPlanListSchema,
  MyPlanSchema,
  ReviewQueueSchema,
  ReviewPlanSchema,
  PlanListSchema,
  PlanSchema,
  BalancesSchema,
  BookingListSchema,
  BookingSchema,
  ExpenseChangedSchema,
  ExpenseCreatedSchema,
  ExpenseDeletedSchema,
  ExpenseListSchema,
  ExpenseSchema,
  SettlementCreatedSchema,
  TripRatesSchema,
  NotificationPageSchema,
  PhotoListSchema,
  PhotoSchema,
  VideoSchema,
  VideoListSchema,
  DiaryListSchema,
  StopMediaListSchema,
  TravelersSchema,
  TripSchema,
  SavedListSchema,
  SavedPlaceSchema,
  SavedPlanListSchema,
  ReviewListSchema,
  ReviewSchema,
  CreatorPageSchema,
  PublicListSchema,
  ModerationQueueSchema,
  ReportSchema,
  StopNoticeSchema,
} from "@app/contracts";
import { afterAll, describe, expect, it } from "vitest";
import { COPYRIGHT_XYZ, fakeVideo, indexOfText } from "./platform/testing/video-fixtures.js";
import { createApi, createApp, type AppDeps } from "./app.js";
import { InMemoryFileStorage } from "./platform/in-memory-file-storage.js";
import { InMemoryAuthProvider } from "./modules/identidad/testing.js";
import {
  InMemoryGeocoding,
  LinkMapResolver,
  LocalTimeZoneLookup,
  StraightLineEstimator,
} from "./modules/lugares/index.js";
import { createProfileIdResolver, DrizzleProfileRepository } from "./modules/perfil/index.js";
import { DrizzleTripRepository, type Stop } from "./modules/viajes/index.js";
import { ANONYMOUS_MEMBER_NAME, DrizzleGroupRepository } from "./modules/grupo/index.js";
import { DrizzlePlanRepository, PostgresSearchIndex, reindexPlan } from "./modules/planes/index.js";
import { buildDraft, buildPlan, nextVersion } from "./modules/planes/testing/fixtures.js";
import { DrizzleSavedRepository } from "./modules/guardados/index.js";
import { DrizzleReportRepository, DrizzleReviewRepository } from "./modules/comunidad/index.js";
import { DrizzleNotificationRepository } from "./modules/notificaciones/index.js";
import { DrizzleBookingRepository } from "./modules/cartera/index.js";
import {
  DrizzlePendingDeletions,
  createPlanMediaStore,
  DrizzleMemoryRepository,
  DrizzlePhotoRepository,
  DrizzlePlanMediaRepository,
  DrizzleVideoRepository,
} from "./modules/medios/index.js";
import {
  DrizzleExpenseRepository,
  InMemoryExchangeRates,
  InMemoryReceiptOcr,
} from "./modules/gastos/index.js";
import { DrizzleAcceptanceRepository } from "./modules/soporte-legal/index.js";
import { DrizzleSettingsRepository } from "./modules/sistema/index.js";
import { createDb } from "./platform/db.js";
import { createEventBus } from "./platform/events.js";
import { testConfig } from "./test-support.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL es obligatoria para test:int");

/** Tiempo máximo por petición: una que se cuelga falla aquí, no al agotar el del test. */
const REQUEST_TIMEOUT_MS = 4000;
const PASSWORD = "clave-segura-1";
const DOCS = ["terminos-uso@2026-12-19", "privacidad@2026-12-19", "mayoria-edad@2026-12-19"];
const RUN = `${String(Date.now())}-${String(Math.floor(Math.random() * 1e6))}`;
const PLACE = (name: string, lat: number) => ({
  name,
  address: "Japón",
  lat,
  lng: 135.7681,
  source: "search",
  ref: null,
});
const TRIP = {
  name: "Kioto en grupo",
  destination: PLACE("Kioto", 35.0116),
  startDate: "2027-10-14",
  endDate: "2027-10-17",
};

// Compartidos entre peticiones como en producción: la identidad vive fuera de la base.
const auth = new InMemoryAuthProvider();
const geocoding = new InMemoryGeocoding();
// Tipos fijos y sin red: JPY a 162,53 por euro.
const exchangeRates = new InMemoryExchangeRates({ JPY: "162.530000000000" });
// Lector de tickets falso: el real es Workers AI.
const receiptOcr = new InMemoryReceiptOcr({
  total: "5.600",
  currency: "JPY",
  merchant: "Ramen",
  date: "2026-12-19",
});
// Compartido entre peticiones como R2: lo que una sube, otra lo descarga.
class FlakyFileStorage extends InMemoryFileStorage {
  /** Con `true`, todo borrado falla, como un R2 caído. */
  failDeletes = false;
  override delete(key: string): Promise<void> {
    return this.failDeletes ? Promise.reject(new Error("R2 caído")) : super.delete(key);
  }
}
const fileStorage = new FlakyFileStorage();
const createdProfiles: string[] = [];
const createdTrips: string[] = [];
const createdPlans: string[] = [];
let people = 0;

/** Las dependencias de la app sobre una conexión, como las monta `main.ts` en cada invocación. */
function depsOn(database: ReturnType<typeof createDb>): AppDeps {
  const profileRepository = new DrizzleProfileRepository(database.db);
  return {
    config: testConfig({ databaseUrl: databaseUrl as string }),
    settings: new DrizzleSettingsRepository(database.db),
    errorReporter: { capture() {} },
    logger: { info() {}, error() {} },
    auth,
    events: createEventBus(),
    // Sin límites: aquí no se prueban, y todas las peticiones salen de la misma IP.
    rateLimiter: { hit: () => Promise.resolve({ allowed: true }) },
    profiles: createProfileIdResolver({ repo: profileRepository }),
    profileRepository,
    acceptanceRepository: new DrizzleAcceptanceRepository(database.db),
    geocoding,
    mapLinks: new LinkMapResolver({
      fetch: () => Promise.reject(new Error("sin red en los tests")),
      geocoding,
    }),
    travelEstimator: new StraightLineEstimator(),
    tripRepository: new DrizzleTripRepository(database.db),
    groupRepository: new DrizzleGroupRepository(database.db),
    notificationRepository: new DrizzleNotificationRepository(database.db),
    expenseRepository: new DrizzleExpenseRepository(database.db),
    exchangeRates,
    receiptOcr,
    timeZones: new LocalTimeZoneLookup(),
    fileStorage,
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

/** El handler `scheduled`: «¿Qué tal fue?» con `now`, con su propia conexión. */
async function sendReviewPromptsAt(now: Date): Promise<number> {
  const database = createDb(databaseUrl as string);
  try {
    return await createApi(depsOn(database)).jobs.sendReviewPrompts(now);
  } finally {
    await database.close();
  }
}

/** Una petición con su propio cliente de base, como hace `main.ts` en cada `fetch`. */
async function call(
  method: string,
  path: string,
  token?: string,
  body?: unknown,
  extraHeaders: Record<string, string> = {},
) {
  const database = createDb(databaseUrl as string);
  const app = createApp(depsOn(database));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`TIMEOUT ${method} ${path}: la petición se quedó colgada`));
    }, REQUEST_TIMEOUT_MS);
  });
  const response = await Promise.race([
    app.request(path, {
      method,
      headers: {
        ...extraHeaders,
        "cf-connecting-ip": "203.0.113.7",
        ...(body === undefined || body instanceof FormData || body instanceof Uint8Array
          ? {}
          : { "content-type": "application/json" }),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      ...(body === undefined
        ? {}
        : {
            body:
              body instanceof FormData || body instanceof Uint8Array
                ? (body as BodyInit)
                : JSON.stringify(body),
          }),
    }),
    timeout,
  ]).catch((error: unknown) => {
    // Colgada: su conexión no se puede cerrar con orden; se abandona.
    void database.close().catch(() => {});
    throw error;
  });
  clearTimeout(timer);
  // En bytes: las descargas de ficheros no son texto.
  const bytes = new Uint8Array(await response.arrayBuffer());
  const text = new TextDecoder().decode(bytes);
  await database.close();
  return {
    status: response.status,
    headers: response.headers,
    bytes,
    json: () => JSON.parse(text) as unknown,
    text,
  };
}

async function ok(method: string, path: string, token?: string, body?: unknown) {
  const res = await call(method, path, token, body);
  if (res.status >= 300) throw new Error(`${method} ${path} → ${String(res.status)} ${res.text}`);
  return res;
}

/** Una persona registrada, verificada y con perfil. */
async function person(label: string) {
  people += 1;
  const email = `${label}-${RUN}-${String(people)}@example.test`;
  await ok("POST", "/v1/identidad/registro", undefined, {
    name: label,
    email,
    password: PASSWORD,
    acceptedDocuments: DOCS,
  });
  await ok("POST", "/v1/identidad/verificar", undefined, { email, code: auth.readCode(email) });
  const session = await auth.signIn(email, PASSWORD);
  if (!session.ok) throw new Error("signIn falló");
  const token = session.value.accessToken;
  const me = (await ok("GET", "/v1/perfil/yo", token)).json() as { id: string };
  createdProfiles.push(me.id);
  return { token, profileId: me.id };
}

async function newTrip(token: string) {
  const trip = TripSchema.parse((await ok("POST", "/v1/viajes", token, TRIP)).json());
  createdTrips.push(trip.id);
  return { trip, base: `/v1/viajes/${trip.id}` };
}

/** Los avisos que ve una persona, del tipo dado, leídos por la API contra Postgres. */
const noticesOf = async (token: string, type: string) =>
  NotificationPageSchema.parse((await ok("GET", "/v1/notificaciones", token)).json()).items.filter(
    (n) => n.type === type,
  );

/** Todas las paradas del viaje, día tras día. */
const stopsOf = (body: unknown) => TripSchema.parse(body).days.flatMap((d) => d.stops);

async function join(base: string, organizer: string, invitee: string) {
  const link = (
    await ok("PUT", `${base}/invitaciones/enlace`, organizer, { role: "traveler" })
  ).json() as {
    url: string;
  };
  const token = link.url.slice(link.url.lastIndexOf("/") + 1);
  await ok("POST", `/v1/invitaciones/${token}/aceptar`, invitee);
}

/**
 * Un viaje con dos paradas el día 1, escritas directamente en la base: así editar, mover y borrar
 * se prueban cada uno por su lado, sin depender de que añadir funcione.
 */
async function tripWithStops() {
  const ana = await person("ana");
  const { trip, base } = await newTrip(ana.token);
  const seed = createDb(databaseUrl as string);
  const at = new Date();
  const stop = (id: string, position: number, name: string, lat: number): Stop => ({
    id,
    tripId: trip.id,
    dayNumber: 1,
    position,
    place: { ...PLACE(name, lat), source: "search" },
    startTime: null,
    durationMinutes: null,
    estimatedCost: null,
    notes: null,
    travelFromPrevious: null,
    travelNote: null,
    sourcePlan: null,
    createdAt: at,
    updatedAt: at,
  });
  const a = crypto.randomUUID();
  const b = crypto.randomUUID();
  try {
    await new DrizzleTripRepository(seed.db).replaceDayStops(
      trip.id,
      [1],
      [stop(a, 0, "A", 35.01), stop(b, 1, "B", 35.02)],
    );
  } finally {
    await seed.close();
  }
  return { ana, base, a, b };
}

/** Lista SQL de ids, solo uuids que devolvió la API (las fronteras no dejan importar `drizzle-orm` aquí). */
function uuidList(ids: string[]): string {
  for (const id of ids) {
    if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error(`id inesperado: ${id}`);
  }
  return ids.map((id) => `'${id}'`).join(", ");
}

afterAll(async () => {
  const cleanup = createDb(databaseUrl);
  try {
    if (createdTrips.length > 0) {
      const ids = uuidList(createdTrips);
      await cleanup.db.execute(
        `delete from notificaciones.notifications where trip_id in (${ids})`,
      );
      await cleanup.db.execute(`delete from gastos.expenses where trip_id in (${ids})`);
      await cleanup.db.execute(`delete from gastos.expense_tombstones where trip_id in (${ids})`);
      await cleanup.db.execute(`delete from gastos.settlements where trip_id in (${ids})`);
      await cleanup.db.execute(`delete from gastos.reminders where trip_id in (${ids})`);
      await cleanup.db.execute(`delete from cartera.bookings where trip_id in (${ids})`);
      await cleanup.db.execute(`delete from medios.photos where trip_id in (${ids})`);
      await cleanup.db.execute(`delete from medios.videos where trip_id in (${ids})`);
      await cleanup.db.execute(`delete from medios.memories where trip_id in (${ids})`);
      await cleanup.db.execute(`delete from grupo.invitations where trip_id in (${ids})`);
      await cleanup.db.execute(`delete from grupo.participants where trip_id in (${ids})`);
      await cleanup.db.execute(`delete from viajes.trips where id in (${ids})`);
    }
    if (createdPlans.length > 0) {
      const ids = uuidList(createdPlans);
      // Las fotos de cada reseña se van en cascada con ella.
      await cleanup.db.execute(`delete from comunidad.reviews where plan_id in (${ids})`);
      await cleanup.db.execute(`delete from medios.plan_media where plan_id in (${ids})`);
      for (const table of [
        "blocked_media",
        "plan_search",
        "plan_reviews",
        "plan_uses",
        "plan_drafts",
        "plan_stops",
        "plan_days",
        "plan_versions",
        "plans",
      ]) {
        const column = table === "plans" ? "id" : "plan_id";
        await cleanup.db.execute(`delete from planes.${table} where ${column} in (${ids})`);
      }
    }
    if (createdProfiles.length > 0) {
      const ids = uuidList(createdProfiles);
      await cleanup.db.execute(
        `delete from notificaciones.notifications where recipient_profile_id in (${ids})`,
      );
      await cleanup.db.execute(
        `delete from soporte_legal.acceptances where profile_id in (${ids})`,
      );
      // Los elementos de lista se van en cascada con la lista y con el lugar.
      await cleanup.db.execute(`delete from guardados.lists where profile_id in (${ids})`);
      await cleanup.db.execute(`delete from guardados.saved_places where profile_id in (${ids})`);
      await cleanup.db.execute(`delete from guardados.saved_plans where profile_id in (${ids})`);
      await cleanup.db.execute(`delete from planes.reviewers where profile_id in (${ids})`);
      await cleanup.db.execute(
        `delete from comunidad.review_media where uploader_profile_id in (${ids})`,
      );
      await cleanup.db.execute(
        `delete from comunidad.hidden_creators where profile_id in (${ids})`,
      );
      await cleanup.db.execute(
        `delete from comunidad.review_creations where profile_id in (${ids})`,
      );
      await cleanup.db.execute(`delete from planes.use_requests where profile_id in (${ids})`);
      await cleanup.db.execute(
        `delete from comunidad.reports where reporter_profile_id in (${ids})`,
      );
      await cleanup.db.execute(`delete from comunidad.stop_notices where profile_id in (${ids})`);
      await cleanup.db.execute(`delete from comunidad.review_prompts where profile_id in (${ids})`);
      await cleanup.db.execute(`delete from perfil.profiles where id in (${ids})`);
    }
  } finally {
    await cleanup.close();
  }
});

describe("the app on one connection per request (max: 1)", () => {
  it("adds a stop without hanging", async () => {
    const ana = await person("ana");
    const { base } = await newTrip(ana.token);
    await ok("POST", `${base}/paradas`, ana.token, { place: PLACE("A", 35.01), dayNumber: 1 });
    const added = await ok("POST", `${base}/paradas`, ana.token, {
      place: PLACE("B", 35.02),
      dayNumber: 1,
    });
    expect(stopsOf(added.json()).map((s) => s.place.name)).toEqual(["A", "B"]);
  });

  it("edits a stop without hanging", async () => {
    const { ana, base, a } = await tripWithStops();
    const edited = await ok("PATCH", `${base}/paradas/${a}`, ana.token, { notes: "Templo" });
    expect(stopsOf(edited.json()).find((s) => s.id === a)?.notes).toBe("Templo");
  });

  it("moves a stop without hanging", async () => {
    const { ana, base, b } = await tripWithStops();
    const moved = await ok("POST", `${base}/paradas/${b}/mover`, ana.token, {
      dayNumber: 2,
      index: 0,
    });
    expect(TripSchema.parse(moved.json()).days[1]?.stops.map((s) => s.id)).toEqual([b]);
  });

  it("deletes a stop without hanging", async () => {
    const { ana, base, a, b } = await tripWithStops();
    const deleted = await ok("DELETE", `${base}/paradas/${a}`, ana.token);
    expect(stopsOf(deleted.json()).map((s) => s.id)).toEqual([b]);
  });

  it("updates the trip without hanging", async () => {
    const ana = await person("ana");
    const { base } = await newTrip(ana.token);
    const updated = await ok("PATCH", base, ana.token, { endDate: "2027-10-18" });
    expect(TripSchema.parse(updated.json()).days).toHaveLength(5);
  });

  it("lets a traveler who joined edit the plan, and updates the trip", async () => {
    const ana = await person("ana");
    const tom = await person("tom");
    const { base } = await newTrip(ana.token);
    await join(base, ana.token, tom.token);

    await ok("POST", `${base}/paradas`, tom.token, { place: PLACE("C", 35.03), dayNumber: 1 });
    const updated = await ok("PATCH", base, tom.token, { name: "Kioto y Nara" });
    expect(TripSchema.parse(updated.json()).name).toBe("Kioto y Nara");
  });

  it("accepts link and personal invitations without hanging", async () => {
    const ana = await person("ana");
    const tom = await person("tom");
    const bea = await person("bea");
    const { base } = await newTrip(ana.token);
    await join(base, ana.token, tom.token);

    const personal = (await ok("POST", `${base}/invitaciones`, ana.token, {
      inviteeName: "Bea",
      role: "viewer",
    }).then((r) => r.json())) as { url: string };
    const token = personal.url.slice(personal.url.lastIndexOf("/") + 1);
    await ok("POST", `/v1/invitaciones/${token}/aceptar`, bea.token);
    // Aceptar otra vez es idempotente.
    await ok("POST", `/v1/invitaciones/${token}/aceptar`, bea.token);

    const seen = TripSchema.parse((await ok("GET", base, bea.token)).json());
    expect(seen.myRole).toBe("viewer");
  });

  it("leaves, hands the organizer role over and deletes an account without hanging", async () => {
    const ana = await person("ana");
    const tom = await person("tom");
    const bea = await person("bea");
    const carl = await person("carl");
    const { base } = await newTrip(ana.token);
    for (const p of [tom, bea, carl]) await join(base, ana.token, p.token);

    // Un miembro sale.
    await ok("POST", `${base}/salir`, carl.token, {});
    // La organizadora sale pasándole el cargo a Tom.
    const list = TravelersSchema.parse((await ok("GET", `${base}/viajeros`, ana.token)).json());
    const tomRow = list.members.find((m) => m.name === "tom");
    await ok("POST", `${base}/salir`, ana.token, {
      newOrganizerParticipantId: tomRow?.participantId,
    });
    expect(TripSchema.parse((await ok("GET", base, tom.token)).json()).myRole).toBe("organizer");

    // Tom borra su cuenta: el cargo pasa a Bea.
    const deleted = await call("DELETE", "/v1/perfil/yo", tom.token, { confirmation: "ELIMINAR" });
    expect(deleted.status).toBe(204);
    expect(TripSchema.parse((await ok("GET", base, bea.token)).json()).myRole).toBe("organizer");
  });

  it("claims a guest sheet on accept and the organizer undoes it, without hanging", async () => {
    const ana = await person("ana");
    const tom = await person("tom");
    const { base } = await newTrip(ana.token);
    const guest = (
      await ok("POST", `${base}/viajeros/sin-cuenta`, ana.token, { name: "Pepa" })
    ).json() as { participantId: string };
    const link = (
      await ok("PUT", `${base}/invitaciones/enlace`, ana.token, { role: "spender" })
    ).json() as { url: string };
    const token = link.url.slice(link.url.lastIndexOf("/") + 1);

    const claimable = (await ok("GET", `/v1/invitaciones/${token}/sin-cuenta`, tom.token)).json();
    expect(claimable).toEqual({ guests: [{ id: guest.participantId, displayName: "Pepa" }] });
    await ok("POST", `/v1/invitaciones/${token}/aceptar`, tom.token, {
      claimGuestId: guest.participantId,
    });
    expect(TripSchema.parse((await ok("GET", base, tom.token)).json()).myRole).toBe("spender");
    expect(await noticesOf(ana.token, "guest_claimed")).toEqual([
      expect.objectContaining({
        actorName: "tom",
        detail: {
          text: null,
          amount: null,
          count: null,
          subjectName: "Pepa",
          kind: null,
          stopId: null,
          note: null,
        },
      }),
    ]);
    const claimed = TravelersSchema.parse((await ok("GET", `${base}/viajeros`, ana.token)).json());
    expect(claimed.members.find((m) => m.participantId === guest.participantId)).toMatchObject({
      name: "tom",
      claimedFromName: "Pepa",
    });

    // Tom tiene una reserva privada (y Ana una del grupo): al deshacer la unión, la privada se va.
    const reserva = (title: string, visibility: string) => ({
      kind: "lodging",
      title,
      startDate: "2027-10-14",
      startTime: null,
      endDate: null,
      endTime: null,
      locator: null,
      notes: null,
      price: null,
      code: null,
      visibility,
    });
    await ok("POST", `${base}/reservas`, tom.token, reserva("Solo mía", "private"));
    await ok("POST", `${base}/reservas`, ana.token, reserva("Del grupo", "group"));
    const titlesOf = async () =>
      (
        (await ok("GET", `${base}/reservas`, tom.token)).json() as { bookings: { title: string }[] }
      ).bookings
        .map((b) => b.title)
        .sort();
    expect(await titlesOf()).toEqual(["Del grupo", "Solo mía"]);

    await ok("POST", `${base}/viajeros/${guest.participantId}/deshacer-union`, ana.token);
    expect(await titlesOf()).toEqual(["Del grupo"]);
    const undone = TravelersSchema.parse((await ok("GET", `${base}/viajeros`, ana.token)).json());
    expect(undone.members.find((m) => m.participantId === guest.participantId)).toMatchObject({
      name: "Pepa",
      role: "guest",
      claimedFromName: null,
    });
    expect(TripSchema.parse((await ok("GET", base, tom.token)).json()).myRole).toBe("spender");
  });

  it("splits expenses in two currencies, records a payment and sums the balances to 0", async () => {
    const ana = await person("ana");
    const tom = await person("tom");
    const { trip, base } = await newTrip(ana.token);
    await join(base, ana.token, tom.token);
    const marta = (
      await ok("POST", `${base}/viajeros/sin-cuenta`, ana.token, { name: "Marta" })
    ).json() as { participantId: string };
    const list = TravelersSchema.parse((await ok("GET", `${base}/viajeros`, ana.token)).json());
    const idOf = (name: string) =>
      list.members.find((m) => m.name === name)?.participantId as string;
    const [anaId, tomId, martaId] = [idOf("ana"), idOf("tom"), marta.participantId];

    // 30,00 EUR a partes iguales, paga Ana (la moneda del viaje es EUR).
    const dinner = await ok("POST", `${base}/gastos`, ana.token, {
      description: "Cena",
      category: "food",
      amount: { amountMinor: 3000, currency: "EUR" },
      spentAt: "2027-10-14T19:00:00.000Z",
      paidBy: anaId,
      stopId: null,
      split: { mode: "equal", participants: [anaId, tomId, martaId] },
    });
    expect(ExpenseSchema.parse(dinner.json()).rate).toBe("1");
    // Tom, que no pagó, recibe el aviso con el gasto; Ana, que lo apuntó, no.
    expect(await noticesOf(tom.token, "expense_added")).toEqual([
      expect.objectContaining({
        actorName: "ana",
        detail: {
          text: "Cena",
          amount: { amountMinor: 3000, currency: "EUR" },
          count: 1,
          subjectName: null,
          kind: null,
          stopId: null,
          note: null,
        },
      }),
    ]);
    expect(await noticesOf(ana.token, "expense_added")).toEqual([]);

    // 4.500 JPY con importes exactos, paga Ana; Tom lo apunta (escribe cualquier miembro).
    const yen = ExpenseSchema.parse(
      (
        await ok("POST", `${base}/gastos`, tom.token, {
          description: "Ramen y templos",
          category: "activities",
          amount: { amountMinor: 4500, currency: "JPY" },
          spentAt: "2027-10-15T10:00:00.000Z",
          paidBy: anaId,
          stopId: null,
          split: {
            mode: "exact",
            shares: [
              { participantId: anaId, amountMinor: 2000 },
              { participantId: tomId, amountMinor: 2000 },
              { participantId: martaId, amountMinor: 500 },
            ],
          },
        })
      ).json(),
    );
    expect(yen.rateSource).toBe("provider");
    expect(yen.converted).toEqual({ amountMinor: 2769, currency: "EUR" });
    expect(yen.shares.map((s) => s.converted.amountMinor)).toEqual([1231, 1231, 307]);
    expect(exchangeRates.requested).toContain("2027-10-15");

    // Pago parcial: Tom paga 10,00 € a Ana.
    await ok("POST", `${base}/pagos`, tom.token, {
      from: tomId,
      to: anaId,
      amountMinor: 1000,
      method: "cash",
    });

    const balances = BalancesSchema.parse((await ok("GET", `${base}/saldos`, tom.token)).json());
    const byName = Object.fromEntries(balances.people.map((p) => [p.name, p.balance.amountMinor]));
    expect(byName).toEqual({ ana: 2538, tom: -1231, Marta: -1307 });
    expect(balances.people.reduce((acc, p) => acc + p.balance.amountMinor, 0)).toBe(0);
    expect(balances.transfers).toEqual([
      { from: martaId, to: anaId, amount: { amountMinor: 1307, currency: "EUR" } },
      { from: tomId, to: anaId, amount: { amountMinor: 1231, currency: "EUR" } },
    ]);

    // Recordar usa la base de verdad: una vez sí, la segunda el mismo día no; sin cuenta, nunca.
    const remind = (from: string) =>
      call("POST", `${base}/saldos/recordar`, ana.token, { from, to: anaId });
    expect((await remind(tomId)).status).toBe(204);
    const reminders = await noticesOf(tom.token, "payment_reminder");
    expect(reminders.map((n) => [n.actorName, n.detail?.subjectName])).toEqual([["ana", "ana"]]);
    expect((await remind(tomId)).status).toBe(429);
    expect((await remind(martaId)).status).toBe(409);

    const summary = (await ok("GET", `${base}/gastos?tz=Europe/Madrid`, tom.token)).json() as {
      total: { amountMinor: number };
      myBalance: { amountMinor: number };
    };
    expect(summary.total.amountMinor).toBe(5769);
    expect(summary.myBalance.amountMinor).toBe(-1231);

    // Detalle y lista.
    const detail = ExpenseSchema.parse(
      (await ok("GET", `${base}/gastos/${yen.id}`, tom.token)).json(),
    );
    expect(detail.shares.map((x) => x.name)).toEqual(["ana", "tom", "Marta"]);
    const listed = ExpenseListSchema.parse(
      (await ok("GET", `${base}/gastos/lista`, tom.token)).json(),
    );
    expect(listed.expenses).toHaveLength(2);

    // Resumen en texto y exportación de datos (con la sección gastos).
    const shared = (await ok("GET", `${base}/gastos/resumen-texto`, tom.token)).json() as {
      text: string;
    };
    expect(shared.text).toContain("Total: 57,69 €");
    const exported = (await ok("GET", "/v1/perfil/yo/datos", tom.token)).json() as {
      gastos: { expenses: unknown[]; settlements: unknown[] };
    };
    expect(exported.gastos.expenses).toHaveLength(2);
    expect(exported.gastos.settlements).toHaveLength(1);

    // Editar solo la descripción conserva el tipo y no pide tipos; cambiar el importe sí.
    const yenBody = (amountMinor: number, shares: number[], description: string) => ({
      description,
      category: "activities",
      amount: { amountMinor, currency: "JPY" },
      spentAt: "2027-10-15T10:00:00.000Z",
      paidBy: anaId,
      stopId: null,
      split: {
        mode: "exact",
        shares: [anaId, tomId, martaId].map((participantId, i) => ({
          participantId,
          amountMinor: shares[i],
        })),
      },
    });
    const asked = exchangeRates.requested.length;
    const renamed = ExpenseSchema.parse(
      (
        await ok(
          "PUT",
          `${base}/gastos/${yen.id}`,
          tom.token,
          yenBody(4500, [2000, 2000, 500], "Ramen"),
        )
      ).json(),
    );
    expect(renamed).toMatchObject({ description: "Ramen", rate: yen.rate, rateDate: yen.rateDate });
    expect(renamed.converted).toEqual(yen.converted);
    expect(exchangeRates.requested).toHaveLength(asked);
    const bigger = ExpenseSchema.parse(
      (
        await ok(
          "PUT",
          `${base}/gastos/${yen.id}`,
          tom.token,
          yenBody(9000, [4000, 4000, 1000], "Ramen"),
        )
      ).json(),
    );
    expect(bigger.converted).toEqual({ amountMinor: 5537, currency: "EUR" });
    expect(exchangeRates.requested).toHaveLength(asked + 1);

    // Deshacer el pago y borrar un gasto.
    await ok("DELETE", `${base}/pagos/${balances.settlements[0]?.id ?? ""}`, ana.token);
    await ok("DELETE", `${base}/gastos/${yen.id}`, ana.token);
    const after = BalancesSchema.parse((await ok("GET", `${base}/saldos`, tom.token)).json());
    expect(after.settlements).toEqual([]);
    expect(after.total.amountMinor).toBe(3000);

    // Borrar el viaje se lleva sus gastos.
    await ok("DELETE", base, ana.token);
    const gone = createDb(databaseUrl);
    try {
      expect(await new DrizzleExpenseRepository(gone.db).hasActivity(trip.id)).toBe(false);
    } finally {
      await gone.close();
    }
  });

  it("syncs offline changes on one connection: client ids, versions, deleted, duplicates and rates", async () => {
    const ana = await person("ana");
    const tom = await person("tom");
    const { base } = await newTrip(ana.token);
    await join(base, ana.token, tom.token);
    const list = TravelersSchema.parse((await ok("GET", `${base}/viajeros`, ana.token)).json());
    const idOf = (name: string) =>
      list.members.find((m) => m.name === name)?.participantId as string;
    const [anaId, tomId] = [idOf("ana"), idOf("tom")];
    const id = crypto.randomUUID();
    const body = (amountMinor: number, description = "Cena") => ({
      description,
      category: "food",
      amount: { amountMinor, currency: "EUR" },
      spentAt: "2027-10-14T19:00:00.000Z",
      paidBy: anaId,
      stopId: null,
      split: { mode: "equal", participants: [anaId, tomId] },
    });

    // Foco de revisión, caso 1: reintentar la misma creación.
    const first = await call("POST", `${base}/gastos`, ana.token, { ...body(3000), id });
    const second = await call("POST", `${base}/gastos`, ana.token, { ...body(3000), id });
    expect([first.status, second.status]).toEqual([201, 201]);
    expect(second.json()).toEqual(first.json());
    const conflict = await call("POST", `${base}/gastos`, ana.token, { ...body(3001), id });
    expect(conflict.status).toBe(409);
    expect(JSON.parse(conflict.text)).toMatchObject({ error: { code: "ID_CONFLICT" } });
    expect(
      ExpenseListSchema.parse((await ok("GET", `${base}/gastos/lista`, tom.token)).json()).expenses,
    ).toHaveLength(1);

    // Otro gasto igual el mismo día: aviso de repetido.
    const twin = ExpenseCreatedSchema.parse(
      (await ok("POST", `${base}/gastos`, tom.token, body(3000, "Cena (Tom)"))).json(),
    );
    expect(twin.possibleDuplicateOf).toEqual([id]);

    // Versiones: Tom edita (2), Ana edita sobre la 1 (409) y borra sobre la vieja (409).
    const path = `${base}/gastos/${id}`;
    await ok("PUT", path, tom.token, { ...body(3000, "Cena de Tom"), baseVersion: 1 });
    const stale = await call("PUT", path, ana.token, { ...body(3000, "Mía"), baseVersion: 1 });
    expect(stale.status).toBe(409);
    expect(ExpenseChangedSchema.parse(stale.json()).error.details.current.version).toBe(2);
    expect((await call("DELETE", `${path}?baseVersion=1`, ana.token)).status).toBe(409);
    await ok("DELETE", `${path}?baseVersion=2`, tom.token);
    const deleted = await call("PUT", path, ana.token, { ...body(3000), baseVersion: 2 });
    expect(deleted.status).toBe(410);
    expect(ExpenseDeletedSchema.parse(deleted.json()).error.details.deletedBy.name).toBe("tom");

    // Pagos: repetido en 24 h, y deshacer dos veces. `recordedAt` es la hora del móvil: pasada
    // (más de 1 día por delante de la del servidor da 400).
    const pay = { from: tomId, to: anaId, amountMinor: 500, method: "cash" };
    const hoursAgo = (hours: number) =>
      new Date(Math.floor(Date.now() / 1000) * 1000 - hours * 3_600_000).toISOString();
    const recordedAt = hoursAgo(2);
    const paid = SettlementCreatedSchema.parse(
      (
        await ok("POST", `${base}/pagos`, tom.token, {
          ...pay,
          id: crypto.randomUUID(),
          recordedAt,
        })
      ).json(),
    );
    expect(paid.recordedAt).toBe(recordedAt);
    const repeated = SettlementCreatedSchema.parse(
      (
        await ok("POST", `${base}/pagos`, ana.token, {
          ...pay,
          recordedAt: hoursAgo(1),
        })
      ).json(),
    );
    expect(repeated.possibleDuplicateOf).toEqual([paid.id]);
    expect((await call("DELETE", `${base}/pagos/${paid.id}`, ana.token)).status).toBe(204);
    expect((await call("DELETE", `${base}/pagos/${paid.id}`, ana.token)).status).toBe(204);

    // Tipos para el móvil.
    const rates = TripRatesSchema.parse((await ok("GET", `${base}/tipos`, tom.token)).json());
    expect(rates.rates.JPY).toBe("0.006152710269");
  });

  it("two edits of the same expense at once: the row lock keeps versions in order", async () => {
    const ana = await person("ana");
    const tom = await person("tom");
    const { base } = await newTrip(ana.token);
    await join(base, ana.token, tom.token);
    const list = TravelersSchema.parse((await ok("GET", `${base}/viajeros`, ana.token)).json());
    const ids = list.members.map((m) => m.participantId);
    const body = (description: string) => ({
      description,
      category: "food",
      amount: { amountMinor: 3000, currency: "EUR" },
      spentAt: "2027-10-14T19:00:00.000Z",
      paidBy: ids[0],
      stopId: null,
      split: { mode: "equal", participants: ids },
    });
    const created = ExpenseSchema.parse(
      (await ok("POST", `${base}/gastos`, ana.token, body("Cena"))).json(),
    );
    const path = `${base}/gastos/${created.id}`;

    // Sin baseVersion, cada una en su conexión: las dos se guardan y la versión sube dos veces.
    const free = await Promise.all([
      call("PUT", path, ana.token, body("De Ana")),
      call("PUT", path, tom.token, body("De Tom")),
    ]);
    expect(free.map((r) => r.status)).toEqual([200, 200]);
    const versions = free.map((r) => ExpenseSchema.parse(r.json()).version).sort();
    expect(versions).toEqual([2, 3]);
    expect(ExpenseSchema.parse((await ok("GET", path, ana.token)).json()).version).toBe(3);

    // Las dos sobre la versión 3: una gana y la otra recibe 409 con la 4.
    const raced = await Promise.all([
      call("PUT", path, ana.token, { ...body("Ana otra vez"), baseVersion: 3 }),
      call("PUT", path, tom.token, { ...body("Tom otra vez"), baseVersion: 3 }),
    ]);
    expect(raced.map((r) => r.status).sort()).toEqual([200, 409]);
    const lost = raced.find((r) => r.status === 409);
    expect(ExpenseChangedSchema.parse(lost?.json()).error.details.current.version).toBe(4);
  });

  it("refuses to change the trip currency once it has expenses (409)", async () => {
    const ana = await person("ana");
    const { base } = await newTrip(ana.token);
    const me = TravelersSchema.parse((await ok("GET", `${base}/viajeros`, ana.token)).json());
    const anaId = me.members[0]?.participantId as string;
    // Sin gastos, cambiarla es libre.
    await ok("PATCH", base, ana.token, { currency: "USD" });
    await ok("PATCH", base, ana.token, { currency: "EUR" });
    await ok("POST", `${base}/gastos`, ana.token, {
      description: "Taxi",
      category: "transport",
      amount: { amountMinor: 1500, currency: "EUR" },
      spentAt: "2027-10-14T08:00:00.000Z",
      paidBy: anaId,
      stopId: null,
      split: { mode: "equal", participants: [anaId] },
    });
    const locked = await call("PATCH", base, ana.token, { currency: "USD" });
    expect(locked.status).toBe(409);
    expect(JSON.parse(locked.text)).toMatchObject({ error: { code: "TRIP_CURRENCY_LOCKED" } });
  });

  it("keeps bookings and their files on one connection: private ones, client ids, leave and delete", async () => {
    const ana = await person("ana");
    const tom = await person("tom");
    const { trip, base } = await newTrip(ana.token);
    await join(base, ana.token, tom.token);
    const booking = (overrides: Record<string, unknown> = {}) => ({
      kind: "lodging",
      title: "Ryokan Hiiragiya",
      startDate: "2027-10-14",
      startTime: "15:00",
      endDate: "2027-10-17",
      endTime: "11:00",
      locator: "HY-2231",
      notes: null,
      price: { amountMinor: 54000, currency: "EUR" },
      code: { text: "HY-2231", format: "qr" },
      visibility: "group",
      ...overrides,
    });
    const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 1, 2, 3]);
    const formWith = (id?: string) => {
      const fd = new FormData();
      if (id) fd.append("id", id);
      fd.append("file", new File([pdf], "reserva.pdf", { type: "application/pdf" }));
      return fd;
    };

    // Tom guarda una privada dos veces con el mismo id: una sola, y el mismo 201.
    const privId = "01900000-0000-7000-8000-00000000ca01";
    const priv = booking({ id: privId, visibility: "private" });
    const first = await call("POST", `${base}/reservas`, tom.token, priv);
    const again = await call("POST", `${base}/reservas`, tom.token, priv);
    expect([first.status, again.status]).toEqual([201, 201]);
    expect(again.json()).toEqual(first.json());
    expect((await call("POST", `${base}/reservas`, ana.token, priv)).status).toBe(409);

    // Ana no la ve: no sale en su lista y el detalle da 404.
    const group = BookingSchema.parse(
      (await ok("POST", `${base}/reservas`, ana.token, booking())).json(),
    );
    const anaList = BookingListSchema.parse(
      (await ok("GET", `${base}/reservas`, ana.token)).json(),
    );
    expect(anaList.bookings.map((b) => b.id)).toEqual([group.id]);
    expect((await call("GET", `${base}/reservas/${privId}`, ana.token)).status).toBe(404);

    // Ficheros: Tom sube uno a la del grupo (con id, dos veces) y Ana lo descarga igual.
    const fileId = "01900000-0000-7000-8000-00000000cf01";
    const filesOf = `${base}/reservas/${group.id}/ficheros`;
    expect((await call("POST", filesOf, tom.token, formWith(fileId))).status).toBe(201);
    const upAgain = await call("POST", filesOf, tom.token, formWith(fileId));
    expect(upAgain.status).toBe(201);
    expect(BookingSchema.parse(upAgain.json()).files.map((f) => f.id)).toEqual([fileId]);
    const got = await call("GET", `${filesOf}/${fileId}`, ana.token);
    expect(got.status).toBe(200);
    expect(got.headers.get("content-type")).toBe("application/pdf");
    expect(got.headers.get("etag")).toBe(`"${fileId}"`);
    expect(got.bytes).toEqual(pdf);

    // Una privada con fichero: al salir Tom se borran la fila y el fichero.
    await ok("POST", `${base}/reservas/${privId}/ficheros`, tom.token, formWith());
    await ok("POST", `${base}/salir`, tom.token, {});
    expect(fileStorage.keys().filter((k) => k.includes(privId))).toEqual([]);
    const after = BookingListSchema.parse((await ok("GET", `${base}/reservas`, ana.token)).json());
    expect(after.bookings.map((b) => b.id)).toEqual([group.id]);

    // Borrar la reserva borra sus ficheros; borrar el viaje, todo su prefijo.
    const hotel = BookingSchema.parse(
      (await ok("POST", `${base}/reservas`, ana.token, booking({ title: "Hotel" }))).json(),
    );
    await ok("DELETE", `${base}/reservas/${group.id}`, ana.token);
    expect(fileStorage.keys().filter((k) => k.includes(group.id))).toEqual([]);
    await ok("POST", `${base}/reservas/${hotel.id}/ficheros`, ana.token, formWith());
    await ok("DELETE", base, ana.token);
    expect(fileStorage.keys().filter((k) => k.startsWith(`trips/${trip.id}/`))).toEqual([]);
  });

  it("deleting the last account of a trip also deletes its bookings and files", async () => {
    const bea = await person("bea");
    const { trip, base } = await newTrip(bea.token);
    const created = await ok("POST", `${base}/reservas`, bea.token, {
      kind: "other",
      title: "Entradas",
      startDate: "2027-10-15",
      startTime: null,
      endDate: null,
      endTime: null,
      locator: null,
      notes: null,
      price: null,
      code: null,
      visibility: "group",
    });
    const b = BookingSchema.parse(created.json());
    const fd = new FormData();
    fd.append("file", new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0])], "e.png"));
    await ok("POST", `${base}/reservas/${b.id}/ficheros`, bea.token, fd);
    const deleted = await call("DELETE", "/v1/perfil/yo", bea.token, { confirmation: "ELIMINAR" });
    expect(deleted.status).toBe(204);
    expect(fileStorage.keys().filter((k) => k.startsWith(`trips/${trip.id}/`))).toEqual([]);
    const check = createDb(databaseUrl);
    try {
      const rows = await check.db.execute(
        `select id from cartera.bookings where trip_id = '${trip.id}'`,
      );
      expect(rows.length).toBe(0);
    } finally {
      await check.close();
    }
  });

  it("keeps photos on one connection: metadata, client ids, a race, list, download, move, delete and accounts", async () => {
    const ana = await person("ana");
    const tom = await person("tom");
    const { trip, base } = await newTrip(ana.token);
    await join(base, ana.token, tom.token);
    const added = await ok("POST", `${base}/paradas`, ana.token, {
      place: PLACE("A", 35.01),
      dayNumber: 2,
    });
    const stopId = stopsOf(added.json())[0]?.id ?? "";
    const jpeg = (fill: number, size = 64) => {
      const bytes = new Uint8Array(size).fill(fill);
      bytes.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46, 0xff, 0xda, 0x00, 0x02]);
      return bytes;
    };
    const exif = new Uint8Array([
      0xff, 0xd8, 0xff, 0xe1, 0x00, 0x08, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0xff, 0xda, 0x00,
      0x02,
    ]);
    const form = (id: string, image: Uint8Array<ArrayBuffer>, takenAt?: string) => {
      const fd = new FormData();
      fd.append("id", id);
      if (takenAt) fd.append("takenAt", takenAt);
      fd.append("dayNumber", "2");
      fd.append("stopId", stopId);
      fd.append("width", "2048");
      fd.append("height", "1536");
      fd.append("image", new File([image], "foto.jpg", { type: "image/jpeg" }));
      fd.append("thumb", new File([jpeg(9, 16)], "mini.jpg", { type: "image/jpeg" }));
      return fd;
    };
    const photosOf = `${base}/fotos`;
    const tripKeys = () => fileStorage.keys().filter((k) => k.startsWith(`trips/${trip.id}/`));

    // Con Exif: 422 y nada guardado.
    const withExif = await call("POST", photosOf, tom.token, form(crypto.randomUUID(), exif));
    expect(withExif.status).toBe(422);
    expect(tripKeys()).toEqual([]);

    // Mismo id dos veces: una sola foto y el mismo 201.
    const id = "01900000-0000-7000-8000-00000000fa01";
    const first = await call("POST", photosOf, tom.token, form(id, jpeg(1), "2027-10-15T09:00"));
    const again = await call("POST", photosOf, tom.token, form(id, jpeg(1), "2027-10-15T09:00"));
    expect([first.status, again.status]).toEqual([201, 201]);
    expect(again.json()).toEqual(first.json());

    // El mismo id nuevo subido a la vez con otros bytes: uno gana y lo guardado es lo suyo.
    const raceId = "01900000-0000-7000-8000-00000000fa02";
    const racing = await Promise.all(
      [jpeg(2), jpeg(3)].map((bytes) => call("POST", photosOf, ana.token, form(raceId, bytes))),
    );
    expect(racing.map((r) => r.status).sort()).toEqual([201, 409]);
    const winner = racing.findIndex((r) => r.status === 201);
    const raced = await call("GET", `${photosOf}/${raceId}/imagen`, tom.token);
    expect(raced.bytes).toEqual(jpeg(winner === 0 ? 2 : 3));
    expect(fileStorage.keys().filter((k) => k.includes(raceId))).toHaveLength(2);

    // La lista: la de fecha primero, la sin fecha al final, de una en una.
    const page1 = PhotoListSchema.parse((await ok("GET", `${photosOf}?limit=1`, ana.token)).json());
    expect(page1.photos.map((p) => p.id)).toEqual([id]);
    const next = encodeURIComponent(page1.nextCursor ?? "");
    const page2 = PhotoListSchema.parse(
      (await ok("GET", `${photosOf}?limit=1&cursor=${next}`, ana.token)).json(),
    );
    expect(page2.photos.map((p) => p.id)).toEqual([raceId]);
    expect(page2.nextCursor).toBeNull();

    // Descarga, recolocar y borrar.
    const got = await call("GET", `${photosOf}/${id}/imagen`, ana.token);
    expect(got.headers.get("etag")).toBe(`"${id}"`);
    expect(got.bytes).toEqual(jpeg(1));
    const moved = await ok("PATCH", `${photosOf}/${id}`, ana.token, { dayNumber: 3, stopId: null });
    expect(PhotoSchema.parse(moved.json())).toMatchObject({ dayNumber: 3, stopId: null });
    expect((await call("DELETE", `${photosOf}/${raceId}`, tom.token)).status).toBe(403);
    await ok("DELETE", `${photosOf}/${raceId}`, ana.token);
    expect(fileStorage.keys().filter((k) => k.includes(raceId))).toEqual([]);

    // Tom borra su cuenta: su foto se queda sin autor.
    await ok("DELETE", "/v1/perfil/yo", tom.token, { confirmation: "ELIMINAR" });
    const kept = PhotoListSchema.parse((await ok("GET", photosOf, ana.token)).json());
    expect(kept.photos.map((p) => [p.id, p.uploadedBy])).toEqual([[id, null]]);

    // Ana borra la suya, la última del viaje: el viaje se va con sus fotos y ficheros.
    await ok("DELETE", "/v1/perfil/yo", ana.token, { confirmation: "ELIMINAR" });
    expect(tripKeys()).toEqual([]);
    const check = createDb(databaseUrl);
    try {
      const rows = await check.db.execute(
        `select id from medios.photos where trip_id = '${trip.id}'`,
      );
      expect(rows.length).toBe(0);
    } finally {
      await check.close();
    }
  });

  it("keeps videos on one connection: no location, ranges, client ids, delete and accounts", async () => {
    const ana = await person("ana");
    const tom = await person("tom");
    const vera = await person("vera");
    const { trip, base } = await newTrip(ana.token);
    await join(base, ana.token, tom.token);
    const added = await ok("POST", `${base}/paradas`, ana.token, {
      place: PLACE("A", 35.01),
      dayNumber: 2,
    });
    const stopId = stopsOf(added.json())[0]?.id ?? "";
    const poster = new Uint8Array(32).fill(5);
    poster.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46, 0xff, 0xda, 0x00, 0x02]);
    const form = (id: string) => {
      const fd = new FormData();
      fd.append("id", id);
      fd.append("dayNumber", "2");
      fd.append("stopId", stopId);
      fd.append("durationSeconds", "4");
      fd.append("width", "1280");
      fd.append("height", "720");
      fd.append("poster", new File([poster], "p.jpg", { type: "image/jpeg" }));
      return fd;
    };
    const videosOf = `${base}/videos`;
    const put = (token: string, id: string, video: Uint8Array<ArrayBuffer>) =>
      call("PUT", `${videosOf}/${id}/video`, token, video, { "content-type": "video/mp4" });
    const upload = async (token: string, id: string, video: Uint8Array<ArrayBuffer>) => {
      const created = await call("POST", videosOf, token, form(id));
      return created.status === 201 ? await put(token, id, video) : created;
    };
    const tripKeys = () => fileStorage.keys().filter((k) => k.startsWith(`trips/${trip.id}/`));
    const located = fakeVideo({ withLocation: true, mdatBytes: 3000 }) as Uint8Array<ArrayBuffer>;

    // Sin ubicación: el vídeo guardado ocupa lo mismo y sin ©xyz ni udta.
    const id = "01900000-0000-7000-8000-00000000fb01";
    const created = await call("POST", videosOf, tom.token, form(id));
    const createdAgain = await call("POST", videosOf, tom.token, form(id));
    expect([created.status, createdAgain.status]).toEqual([201, 201]);
    expect(VideoSchema.parse(created.json())).toMatchObject({ id, ready: false });
    // Pendiente: el vídeo no se sirve y solo lo sube quien lo creó.
    expect((await call("GET", `${videosOf}/${id}/video`, tom.token)).status).toBe(404);
    expect((await put(ana.token, id, located)).status).toBe(404);
    const first = await put(tom.token, id, located);
    expect(first.status).toBe(200);
    expect(VideoSchema.parse(first.json())).toMatchObject({
      id,
      ready: true,
      durationSeconds: 4,
      mine: true,
    });
    expect((await put(tom.token, id, located)).status).toBe(409);
    const whole = await call("GET", `${videosOf}/${id}/video`, ana.token);
    expect(whole.status).toBe(200);
    expect(whole.bytes.length).toBe(located.length);
    expect(indexOfText(whole.bytes, COPYRIGHT_XYZ)).toBe(-1);
    expect(indexOfText(whole.bytes, "udta")).toBe(-1);
    expect(indexOfText(whole.bytes, "mdat")).toBe(indexOfText(located, "mdat"));
    expect(fileStorage.keys().filter((k) => k.includes(id))).toHaveLength(2);

    // Rangos y 416.
    const part = await call("GET", `${videosOf}/${id}/video`, ana.token, undefined, {
      Range: "bytes=0-1023",
    });
    expect(part.status).toBe(206);
    expect(part.headers.get("content-range")).toBe(`bytes 0-1023/${String(located.length)}`);
    expect(part.bytes).toEqual(whole.bytes.slice(0, 1024));
    const outside = await call("GET", `${videosOf}/${id}/video`, ana.token, undefined, {
      Range: `bytes=${String(located.length)}-`,
    });
    expect(outside.status).toBe(416);

    // Más de 30,5 s, 422 y sin ficheros nuevos; quien no es del viaje, 404.
    const before = tripKeys().length;
    const tooLong = fakeVideo({ durationSeconds: 31 }) as Uint8Array<ArrayBuffer>;
    const long = await upload(tom.token, crypto.randomUUID(), tooLong);
    expect(long.status).toBe(422);
    // Solo queda la portada de la pendiente.
    expect(tripKeys()).toHaveLength(before + 1);
    const stranger = await upload(vera.token, crypto.randomUUID(), located);
    expect(stranger.status).toBe(404);
    expect((await call("GET", `${videosOf}/${id}/portada`, vera.token)).status).toBe(404);

    // El mismo id nuevo subido a la vez con otros bytes: uno gana y lo guardado es lo suyo.
    const raceId = "01900000-0000-7000-8000-00000000fb02";
    const a = fakeVideo({ durationSeconds: 3 }) as Uint8Array<ArrayBuffer>;
    const b = fakeVideo({ durationSeconds: 6 }) as Uint8Array<ArrayBuffer>;
    expect((await call("POST", videosOf, ana.token, form(raceId))).status).toBe(201);
    const racing = await Promise.all([a, b].map((bytes) => put(ana.token, raceId, bytes)));
    expect(racing.map((r) => r.status).sort()).toEqual([200, 409]);
    const raced = await call("GET", `${videosOf}/${raceId}/video`, ana.token);
    expect(raced.bytes).toEqual(racing.findIndex((r) => r.status === 200) === 0 ? a : b);
    expect(fileStorage.keys().filter((k) => k.includes(raceId))).toHaveLength(2);
    expect(raced.status).toBe(200);

    // Lista y mover: fase 6c.
    const listed = async (token: string) =>
      VideoListSchema.parse((await ok("GET", `${videosOf}?limit=200`, token)).json()).videos;
    expect((await listed(tom.token)).map((v) => v.id).sort()).toEqual([id, raceId].sort());
    const firstPage = VideoListSchema.parse(
      (await ok("GET", `${videosOf}?limit=1`, tom.token)).json(),
    );
    const secondPage = VideoListSchema.parse(
      (
        await ok("GET", `${videosOf}?limit=1&cursor=${firstPage.nextCursor ?? ""}`, tom.token)
      ).json(),
    );
    expect([...firstPage.videos, ...secondPage.videos].map((v) => v.id).sort()).toEqual(
      [id, raceId].sort(),
    );
    expect(secondPage.nextCursor).toBeNull();
    const nowhere = { dayNumber: null, stopId: null };
    expect((await call("PATCH", `${videosOf}/${raceId}`, tom.token, nowhere)).status).toBe(403);
    const moved = await ok("PATCH", `${videosOf}/${id}`, tom.token, nowhere);
    expect(VideoSchema.parse(moved.json())).toMatchObject({ id, ...nowhere, private: false });
    expect((await listed(ana.token)).find((v) => v.id === id)).toMatchObject(nowhere);

    // Borrar: un traveler no borra el de otra persona; el organizador, sí.
    expect((await call("DELETE", `${videosOf}/${raceId}`, tom.token)).status).toBe(403);
    await ok("DELETE", `${videosOf}/${raceId}`, ana.token);
    expect(fileStorage.keys().filter((k) => k.includes(raceId))).toEqual([]);

    // Tom borra su cuenta: su vídeo se queda sin autor.
    await ok("DELETE", "/v1/perfil/yo", tom.token, { confirmation: "ELIMINAR" });
    const check = createDb(databaseUrl);
    try {
      const kept = await check.db.execute(
        `select uploaded_by from medios.videos where id = '${id}'`,
      );
      expect(kept[0]?.uploaded_by).toBeNull();
      // Ana borra la suya, la última del viaje: el viaje se va con sus vídeos y ficheros.
      await ok("DELETE", "/v1/perfil/yo", ana.token, { confirmation: "ELIMINAR" });
      expect(tripKeys()).toEqual([]);
      const rows = await check.db.execute(
        `select id from medios.videos where trip_id = '${trip.id}'`,
      );
      expect(rows.length).toBe(0);
    } finally {
      await check.close();
    }
  });

  it("keeps memories, the diary and plan media on one connection", async () => {
    const ana = await person("ana");
    const tom = await person("tom");
    const vera = await person("vera");
    const { trip, base } = await newTrip(ana.token);
    await join(base, ana.token, tom.token);
    const added = await ok("POST", `${base}/paradas`, ana.token, {
      place: PLACE("A", 35.01),
      dayNumber: 2,
    });
    const stopId = stopsOf(added.json())[0]?.id ?? "";
    const jpeg = (size: number) => {
      const bytes = new Uint8Array(size).fill(3);
      bytes.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46, 0xff, 0xda, 0x00, 0x02]);
      return bytes;
    };
    const photoForm = (id: string, memoryId?: string) => {
      const fd = new FormData();
      fd.append("id", id);
      fd.append("dayNumber", "2");
      fd.append("stopId", stopId);
      if (memoryId) fd.append("memoryId", memoryId);
      fd.append("width", "2048");
      fd.append("height", "1536");
      fd.append("image", new File([jpeg(2000)], "foto.jpg", { type: "image/jpeg" }));
      fd.append("thumb", new File([jpeg(300)], "mini.jpg", { type: "image/jpeg" }));
      return fd;
    };
    const tripKeys = () => fileStorage.keys().filter((k) => k.startsWith(`trips/${trip.id}/`));
    const diaryOf = async (token: string) =>
      DiaryListSchema.parse((await ok("GET", `${base}/diario`, token)).json());

    const m1 = "01900000-0000-7000-8000-00000000fc01";
    const m2 = "01900000-0000-7000-8000-00000000fc02";
    const memory = (id: string, visibility: string) => ({
      id,
      note: "Atardecer",
      dayNumber: 2,
      stopId,
      visibility,
    });
    expect((await call("POST", `${base}/recuerdos`, tom.token, memory(m1, "group"))).status).toBe(
      201,
    );
    // Repetir la creación no duplica.
    expect((await call("POST", `${base}/recuerdos`, tom.token, memory(m1, "group"))).status).toBe(
      201,
    );
    expect((await call("POST", `${base}/recuerdos`, tom.token, memory(m2, "private"))).status).toBe(
      201,
    );
    const p1 = "01900000-0000-7000-8000-00000000fc11";
    const p2 = "01900000-0000-7000-8000-00000000fc12";
    const secret = "01900000-0000-7000-8000-00000000fc13";
    const loose = "01900000-0000-7000-8000-00000000fc14";
    for (const [id, memoryId] of [
      [p1, m1],
      [p2, m1],
      [secret, m2],
    ] as const) {
      expect((await call("POST", `${base}/fotos`, tom.token, photoForm(id, memoryId))).status).toBe(
        201,
      );
    }
    expect((await call("POST", `${base}/fotos`, ana.token, photoForm(loose))).status).toBe(201);
    // Subir a un recuerdo ajeno: 404; a uno que no existe: 404.
    expect(
      (
        await call(
          "POST",
          `${base}/fotos`,
          ana.token,
          photoForm("01900000-0000-7000-8000-00000000fc15", m1),
        )
      ).status,
    ).toBe(404);

    // Diario: ana ve el recuerdo del grupo con sus dos fotos y la foto suelta, no lo privado.
    const forAna = await diaryOf(ana.token);
    expect(forAna.entries).toHaveLength(2);
    expect(forAna.entries.find((e) => e.memory?.id === m1)?.media).toHaveLength(2);
    expect(forAna.entries.find((e) => e.memory === null)?.author).toEqual({ name: "ana" });
    expect((await diaryOf(tom.token)).entries).toHaveLength(3);
    expect((await call("GET", `${base}/fotos/${secret}/imagen`, ana.token)).status).toBe(404);
    expect((await call("GET", `${base}/fotos/${secret}/imagen`, tom.token)).status).toBe(200);
    expect((await call("GET", `${base}/diario`, vera.token)).status).toBe(404);
    const grouped = StopMediaListSchema.parse(
      (await ok("GET", `${base}/medios-por-parada`, ana.token)).json(),
    );
    expect(grouped.stops.map((s) => [s.stopId, s.photos.length])).toEqual([[stopId, 3]]);

    // Medios de un plan: copyFromTrip con los repos de Postgres, ficheros en R2, nada si falta uno.
    const planId = crypto.randomUUID();
    createdPlans.push(planId);
    const conn = createDb(databaseUrl);
    try {
      const store = createPlanMediaStore({
        repo: new DrizzlePhotoRepository(conn.db),
        videos: new DrizzleVideoRepository(conn.db),
        memories: new DrizzleMemoryRepository(conn.db),
        planMedia: new DrizzlePlanMediaRepository(conn.db),
        members: {
          roleOf: () => Promise.resolve("organizer"),
          namesOf: () => Promise.resolve(new Map()),
          planOf: () => Promise.resolve(null),
        },
        storage: fileStorage,
        errorReporter: { capture() {} },
        newId: () => crypto.randomUUID(),
        now: () => new Date(),
      });
      const before = fileStorage.keys();
      const missing = await store.copyFromTrip(ana.profileId, {
        planId,
        version: 1,
        tripId: trip.id,
        items: [p1, loose, secret].map((mediaId, position) => ({ mediaId, stopId, position })),
      });
      // `secret` es de un recuerdo private de tom: para ana no se puede elegir.
      expect(missing).toEqual({ media: [], missing: [secret] });
      expect(fileStorage.keys()).toEqual(before);
      const copied = await store.copyFromTrip(ana.profileId, {
        planId,
        version: 1,
        tripId: trip.id,
        items: [p1, loose].map((mediaId, position) => ({ mediaId, stopId, position })),
      });
      expect(copied.media.map((m) => m.storageKey)).toEqual(
        copied.media.map((m) => `plans/${planId}/1/${m.id}`),
      );
      expect((await store.listForPlan(planId, 1)).map((m) => m.sourceMediaId)).toEqual([p1, loose]);
      const served = await store.serve(planId, 1, copied.media[0]?.id ?? "", "preview");
      expect(served?.kind).toBe("file");
      await store.deleteVersion(planId, 1);
      expect(fileStorage.keys().filter((k) => k.startsWith(`plans/${planId}/`))).toEqual([]);
      expect(await store.listForPlan(planId, 1)).toEqual([]);
    } finally {
      await conn.close();
    }

    // Cambiar a private saca el recuerdo del diario de ana; borrarlo quita filas y ficheros.
    await ok("PATCH", `${base}/recuerdos/${m1}`, tom.token, { visibility: "private" });
    expect((await diaryOf(ana.token)).entries).toHaveLength(1);
    await ok("DELETE", `${base}/recuerdos/${m1}`, tom.token);
    await ok("DELETE", `${base}/recuerdos/${m2}`, tom.token);
    expect(tripKeys().filter((k) => k.includes(`/${p1}/`) || k.includes(`/${secret}/`))).toEqual(
      [],
    );
    // Borrar la cuenta de Tom borra sus recuerdos private con sus fotos (filas y ficheros).
    const m3 = "01900000-0000-7000-8000-00000000fc03";
    const p3 = "01900000-0000-7000-8000-00000000fc16";
    await ok("POST", `${base}/recuerdos`, tom.token, memory(m3, "private"));
    await ok("POST", `${base}/fotos`, tom.token, photoForm(p3, m3));
    expect(tripKeys().some((k) => k.includes(`/${p3}/`))).toBe(true);
    await ok("DELETE", "/v1/perfil/yo", tom.token, { confirmation: "ELIMINAR" });
    expect(tripKeys().some((k) => k.includes(`/${p3}/`))).toBe(false);
    const check = createDb(databaseUrl);
    try {
      const gone = await check.db.execute(`select id from medios.memories where id = '${m3}'`);
      expect(gone.length).toBe(0);
      const gonePhoto = await check.db.execute(`select id from medios.photos where id = '${p3}'`);
      expect(gonePhoto.length).toBe(0);
      const rows = await check.db.execute(
        `select id from medios.memories where trip_id = '${trip.id}'`,
      );
      expect(rows.length).toBe(0);
      const photoRows = await check.db.execute(
        `select id from medios.photos where trip_id = '${trip.id}'`,
      );
      expect(photoRows.map((r) => String(r["id"]))).toEqual([loose]);
    } finally {
      await check.close();
    }
  });

  it("marks own private media and hides it from others, photos and videos", async () => {
    const ana = await person("ana");
    const tom = await person("tom");
    const { base } = await newTrip(ana.token);
    await join(base, ana.token, tom.token);
    const memoryId = "01900000-0000-7000-8000-00000000fc01";
    await ok("POST", `${base}/recuerdos`, tom.token, {
      id: memoryId,
      note: "Solo mío",
      dayNumber: 1,
      stopId: null,
      visibility: "private",
    });
    const jpeg = new Uint8Array(32).fill(7);
    jpeg.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46, 0xff, 0xda, 0x00, 0x02]);
    const file = () => new File([jpeg], "a.jpg", { type: "image/jpeg" });
    const photo = new FormData();
    photo.append("id", "01900000-0000-7000-8000-00000000fc02");
    photo.append("memoryId", memoryId);
    photo.append("width", "10");
    photo.append("height", "10");
    photo.append("image", file());
    photo.append("thumb", file());
    const created = await ok("POST", `${base}/fotos`, tom.token, photo);
    expect(PhotoSchema.parse(created.json()).private).toBe(true);
    const memory2 = "01900000-0000-7000-8000-00000000fc03";
    await ok("POST", `${base}/recuerdos`, tom.token, {
      id: memory2,
      note: null,
      dayNumber: 1,
      stopId: null,
      visibility: "private",
    });
    const video = new FormData();
    const videoId = "01900000-0000-7000-8000-00000000fc04";
    video.append("id", videoId);
    video.append("memoryId", memory2);
    video.append("durationSeconds", "4");
    video.append("width", "10");
    video.append("height", "10");
    video.append("poster", file());
    await ok("POST", `${base}/videos`, tom.token, video);
    await ok(
      "PUT",
      `${base}/videos/${videoId}/video`,
      tom.token,
      fakeVideo({ durationSeconds: 2 }),
    );

    const photos = async (token: string) =>
      PhotoListSchema.parse((await ok("GET", `${base}/fotos`, token)).json()).photos;
    const videos = async (token: string) =>
      VideoListSchema.parse((await ok("GET", `${base}/videos`, token)).json()).videos;
    expect((await photos(tom.token)).map((p) => p.private)).toEqual([true]);
    expect((await videos(tom.token)).map((v) => v.private)).toEqual([true]);
    expect(await photos(ana.token)).toEqual([]);
    expect(await videos(ana.token)).toEqual([]);
  });

  it("a failed file delete is retried, left in medios.pending_deletions and swept by the next delete", async () => {
    const ana = await person("ana");
    const { trip, base } = await newTrip(ana.token);
    const upload = async (id: string) => {
      const bytes = new Uint8Array(64).fill(1);
      bytes.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46, 0xff, 0xda, 0x00, 0x02]);
      const fd = new FormData();
      fd.append("id", id);
      fd.append("width", "2048");
      fd.append("height", "1536");
      fd.append("image", new File([bytes], "foto.jpg", { type: "image/jpeg" }));
      fd.append("thumb", new File([bytes.slice(0, 16)], "mini.jpg", { type: "image/jpeg" }));
      return await call("POST", `${base}/fotos`, ana.token, fd);
    };
    const tripKeys = () => fileStorage.keys().filter((k) => k.startsWith(`trips/${trip.id}/`));
    const pendingKeys = async () => {
      const check = createDb(databaseUrl);
      try {
        const rows = await check.db.execute(
          `select key from medios.pending_deletions where key like 'trips/${trip.id}/%'`,
        );
        return rows.map((row) => String(row["key"])).sort();
      } finally {
        await check.close();
      }
    };
    const one = "01900000-0000-7000-8000-00000000fb01";
    const two = "01900000-0000-7000-8000-00000000fb02";
    expect((await upload(one)).status).toBe(201);
    expect((await upload(two)).status).toBe(201);
    const stored = tripKeys();
    expect(stored).toHaveLength(4);

    // R2 caído: el borrado responde bien (la fila ya no está) y las claves quedan apuntadas.
    fileStorage.failDeletes = true;
    try {
      await ok("DELETE", `${base}/fotos/${one}`, ana.token);
    } finally {
      fileStorage.failDeletes = false;
    }
    expect(tripKeys()).toEqual(stored);
    expect(await pendingKeys()).toEqual(stored.filter((k) => k.includes(one)).sort());

    // R2 vuelve: el siguiente borrado barre lo apuntado.
    await ok("DELETE", `${base}/fotos/${two}`, ana.token);
    expect(tripKeys()).toEqual([]);
    expect(await pendingKeys()).toEqual([]);
  });

  it("reads and searches published plans on one connection and keeps unapproved versions private", async () => {
    const ana = await person("ana");
    const stranger = await person("otra");
    const jpeg = new Uint8Array(100).map((_, i) => i);
    const conn = createDb(databaseUrl);
    const plan = (spec: Parameters<typeof buildPlan>[0]) => {
      const built = buildPlan(spec);
      createdPlans.push(built.plan.id);
      return built;
    };
    const lisboa = plan({
      title: "Lisboa en 3 días",
      city: "Lisboa",
      stopNames: ["Miradouro da Senhora do Monte", "Torre de Belém"],
      authorKind: "profile",
      authorProfileId: ana.profileId,
    });
    const kioto = plan({ title: "Kioto en 4 días", city: "Kioto", country: "JP", days: 4 });
    const draft = plan({ title: "Borrador de ana", city: "Roma", status: "draft" });
    const hidden = plan({
      title: "Retirado",
      city: "Oporto",
      status: "hidden",
      authorKind: "profile",
      authorProfileId: ana.profileId,
    });
    const v2 = nextVersion(lisboa.versions[0] as (typeof lisboa.versions)[0], {
      title: "Lisboa versión dos",
    });
    const mediaIds = {
      photo: crypto.randomUUID(),
      video: crypto.randomUUID(),
      inV2: crypto.randomUUID(),
      inDraft: crypto.randomUUID(),
    };
    try {
      const repo = new DrizzlePlanRepository(conn.db);
      const search = new PostgresSearchIndex(conn.db);
      await repo.insert({ ...lisboa.plan, currentVersion: 2 }, [...lisboa.versions, v2]);
      for (const built of [kioto, draft, hidden]) await repo.insert(built.plan, built.versions);
      for (const id of [lisboa, kioto, draft, hidden].map((b) => b.plan.id)) {
        await reindexPlan({ plans: repo, search }, id);
      }
      const planMedia = new DrizzlePlanMediaRepository(conn.db);
      const put = async (planId: string, version: number, id: string, kind: "photo" | "video") => {
        const base = `plans/${planId}/${String(version)}/${id}`;
        const thumb = kind === "video" ? `${base}-poster` : `${base}-thumb`;
        await planMedia.insertMany([
          {
            id,
            planId,
            version,
            stopId: null,
            kind,
            storageKey: base,
            thumbOrPosterKey: thumb,
            width: 1600,
            height: 1200,
            durationSeconds: kind === "video" ? 9 : null,
            size: jpeg.byteLength,
            position: 0,
            sourceMediaId: null,
            blurredFrom: null,
            people: "none",
            createdAt: new Date(),
          },
        ]);
        const meta = { contentType: kind === "video" ? "video/mp4" : "image/jpeg", size: 100 };
        await fileStorage.put(base, jpeg.buffer, meta);
        await fileStorage.put(thumb, jpeg.slice(0, 10).buffer, {
          contentType: "image/jpeg",
          size: 10,
        });
      };
      await put(lisboa.plan.id, 1, mediaIds.photo, "photo");
      await put(lisboa.plan.id, 1, mediaIds.video, "video");
      await put(lisboa.plan.id, 2, mediaIds.inV2, "photo");
      await put(draft.plan.id, 1, mediaIds.inDraft, "photo");
      // Lo que se enseña de una versión es lo que elige su selección (la del borrador que se envió).
      const select = (planId: string, version: number, ids: string[]) =>
        repo.saveDraft(
          buildDraft(planId, {
            version,
            selection: ids.map((mediaId, position) => ({
              stopId: crypto.randomUUID(),
              source: { kind: "plan" as const, mediaId },
              position,
              people: "none" as const,
            })),
          }),
        );
      await select(lisboa.plan.id, 1, [mediaIds.photo, mediaIds.video]);
      await select(lisboa.plan.id, 2, [mediaIds.inV2]);
      await select(draft.plan.id, 1, [mediaIds.inDraft]);
    } finally {
      await conn.close();
    }

    // Sin sesión: la lista y la búsqueda (sin mayúsculas ni tildes) salen de Postgres.
    const idsOf = async (query: string) =>
      PlanListSchema.parse((await ok("GET", `/v1/planes${query}`)).json()).plans.map((p) => p.id);
    const all = await idsOf("");
    expect(all).toContain(lisboa.plan.id);
    expect(all).toContain(kioto.plan.id);
    expect(all).not.toContain(draft.plan.id);
    expect(all).not.toContain(hidden.plan.id);
    expect(await idsOf("?q=Lisb%C3%B3A")).toEqual([lisboa.plan.id]);
    expect(await idsOf("?q=miradouro")).toEqual([lisboa.plan.id]);
    expect(await idsOf("?q=kyoto")).toEqual([kioto.plan.id]);
    expect(await idsOf("?q=lisboa&duracion=4%2B")).toEqual([]);
    expect(await idsOf("?duracion=4%2B")).toContain(kioto.plan.id);
    expect(await idsOf("?duracion=4%2B")).not.toContain(lisboa.plan.id);

    // La ficha: la versión 1 publicada, con su portada; sin sources.
    const detail = await ok("GET", `/v1/planes/${lisboa.plan.id}`);
    expect(detail.text).not.toContain("sources");
    const view = PlanSchema.parse(detail.json());
    expect(view).toMatchObject({ title: "Lisboa en 3 días", version: 1, saved: false });
    expect(view.cover?.id).toBe(mediaIds.photo);
    expect(view.author).toEqual({
      kind: "profile",
      name: "ana",
      // Sin «Perfil público», el enlace va por id y sin @usuario.
      profileLink: { username: null, profileId: ana.profileId },
    });

    // Foco 1: borrador, versión sin aprobar y medios sin aprobar dan 404 salvo a su autor (los medios).
    for (const token of [undefined, stranger.token, ana.token]) {
      expect((await call("GET", `/v1/planes/${draft.plan.id}`, token)).status).toBe(404);
      for (const { planId, mediaId } of [
        { planId: draft.plan.id, mediaId: mediaIds.inDraft },
        { planId: lisboa.plan.id, mediaId: mediaIds.inV2 },
      ]) {
        const res = await call("GET", `/v1/planes/${planId}/medios/${mediaId}/imagen`, token);
        // La autora ve sus propios ficheros sin aprobar (para corregir el plan), nunca con caché pública.
        const hers = token === ana.token && planId === lisboa.plan.id;
        expect(res.status).toBe(hers ? 200 : 404);
        if (hers) expect(res.headers.get("cache-control")).toMatch(/^private/);
      }
    }

    // Los medios publicados: caché pública y vídeo por rangos.
    const photo = await call("GET", `/v1/planes/${lisboa.plan.id}/medios/${mediaIds.photo}/imagen`);
    expect(photo.status).toBe(200);
    expect(photo.headers.get("cache-control")).toBe("public, max-age=3600");
    expect(photo.bytes).toEqual(jpeg);
    const part = await call(
      "GET",
      `/v1/planes/${lisboa.plan.id}/medios/${mediaIds.video}/video`,
      undefined,
      undefined,
      { range: "bytes=5-9" },
    );
    expect(part.status).toBe(206);
    expect(part.headers.get("content-range")).toBe("bytes 5-9/100");
    expect([...part.bytes]).toEqual([5, 6, 7, 8, 9]);

    // Oculto: 404 a los demás y a ana se le ve con hiddenByAuthor.
    expect((await call("GET", `/v1/planes/${hidden.plan.id}`)).status).toBe(404);
    expect((await call("GET", `/v1/planes/${hidden.plan.id}`, stranger.token)).status).toBe(404);
    const mine = PlanSchema.parse(
      (await ok("GET", `/v1/planes/${hidden.plan.id}`, ana.token)).json(),
    );
    expect(mine.hiddenByAuthor).toBe(true);
  });

  it("makes a plan draft from a trip, sends it to review and publishes, hides and versions it on one connection", async () => {
    const ana = await person("ana");
    const tom = await person("tom");
    const { trip, base } = await newTrip(ana.token);
    await join(base, ana.token, tom.token);
    const added = await ok("POST", `${base}/paradas`, ana.token, {
      place: PLACE("Kinkaku-ji", 35.04),
      dayNumber: 1,
      startTime: "09:30",
      durationMinutes: 60,
      estimatedCost: { amountMinor: 0, currency: "EUR" },
      notes: "Localizador LOC-7QX",
    });
    await ok("POST", `${base}/paradas`, ana.token, {
      place: PLACE("Fushimi Inari", 34.97),
      dayNumber: 1,
      startTime: "13:00",
      durationMinutes: 90,
      estimatedCost: { amountMinor: 2500, currency: "EUR" },
      notes: null,
    });
    const tripStop = stopsOf(added.json())[0]?.id ?? "";
    const jpeg = (size: number) => {
      const bytes = new Uint8Array(size).fill(3);
      bytes.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46, 0xff, 0xda, 0x00, 0x02]);
      return bytes;
    };
    const photoForm = (id: string) => {
      const fd = new FormData();
      fd.append("id", id);
      fd.append("dayNumber", "1");
      fd.append("stopId", tripStop);
      fd.append("width", "2048");
      fd.append("height", "1536");
      fd.append("image", new File([jpeg(2000)], "foto.jpg", { type: "image/jpeg" }));
      fd.append("thumb", new File([jpeg(300)], "mini.jpg", { type: "image/jpeg" }));
      return fd;
    };
    const keep = "01900000-0000-7000-8000-00000000fd01";
    const lost = "01900000-0000-7000-8000-00000000fd02";
    await ok("POST", `${base}/fotos`, tom.token, photoForm(keep));
    await ok("POST", `${base}/fotos`, tom.token, photoForm(lost));

    // Un viaje que no organizo da 403; el mío, un borrador sin nada del grupo.
    expect((await call("POST", "/v1/mis-planes", tom.token, { tripId: trip.id })).status).toBe(403);
    const created = await ok("POST", "/v1/mis-planes", ana.token, { tripId: trip.id });
    const draft = DraftSchema.parse(created.json());
    createdPlans.push(draft.planId);
    for (const secret of ["LOC-7QX", "tom", trip.id]) expect(created.text).not.toContain(secret);
    // Su autora sabe de qué parada del viaje sale cada una.
    expect(draft.itinerary[0]?.stops[0]?.sourceStopId).toBe(tripStop);
    const again = await call("POST", "/v1/mis-planes", ana.token, { tripId: trip.id });
    expect(again.status).toBe(409);
    expect(JSON.parse(again.text)).toMatchObject({
      error: { code: "PLAN_ALREADY_EXISTS", details: { planId: draft.planId } },
    });

    const planStop = draft.itinerary[0]?.stops[0]?.id ?? "";
    const edit = (selection: unknown[]) => {
      return {
        step: draft.step,
        peopleConfirmed: draft.peopleConfirmed,
        itinerary: draft.itinerary.map((day) => ({
          ...day,
          stops: day.stops.map((s) =>
            s.travelToNext === null
              ? s
              : { ...s, travelToNext: { ...s.travelToNext, note: "  Autobús 205  " } },
          ),
        })),
        details: {
          ...draft.details,
          summary: "Dos días entre templos, bosques de bambú y tiendas de té.",
          categories: ["cultura"],
          tips: ["Madruga.", "Lleva efectivo.", "Descálzate en los templos."],
        },
        selection,
      };
    };
    const pick = (mediaId: string, position: number) => ({
      stopId: planStop,
      source: { kind: "trip", mediaId },
      position,
      people: "none",
    });
    await ok(
      "PUT",
      `/v1/mis-planes/${draft.planId}/borrador`,
      ana.token,
      edit([pick(keep, 0), pick(lost, 1)]),
    );

    // Foco 4: una foto del viaje borrada antes de enviar da 409 y no deja nada copiado.
    await ok("DELETE", `${base}/fotos/${lost}`, tom.token);
    const missing = await call("POST", `/v1/mis-planes/${draft.planId}/enviar`, ana.token, {
      confirmed: true,
    });
    expect(missing.status).toBe(409);
    expect(JSON.parse(missing.text)).toMatchObject({
      error: { code: "PLAN_MEDIA_MISSING", details: { mediaIds: [lost] } },
    });
    const planKeys = () =>
      fileStorage.keys().filter((k) => k.startsWith(`plans/${draft.planId}/1/`));
    expect(planKeys()).toEqual([]);

    // Sin la foto borrada, se envía; la foto se copia al plan y la del viaje sigue ahí.
    await ok("PUT", `/v1/mis-planes/${draft.planId}/borrador`, ana.token, edit([pick(keep, 0)]));
    const unchecked = await call("POST", `/v1/mis-planes/${draft.planId}/enviar`, ana.token, {
      confirmed: false,
    });
    expect(unchecked.status).toBe(422);
    const sent = MyPlanSchema.parse(
      (
        await ok("POST", `/v1/mis-planes/${draft.planId}/enviar`, ana.token, { confirmed: true })
      ).json(),
    );
    expect(sent).toMatchObject({ status: "in_review", stops: 2 });
    expect(sent.cover?.stopId).toBe(planStop);
    expect(planKeys()).toHaveLength(2);
    expect(
      fileStorage.keys().filter((k) => k.startsWith(`trips/${trip.id}/photos/${keep}`)),
    ).not.toEqual([]);
    expect((await call("GET", `/v1/planes/${draft.planId}`)).status).toBe(404);

    // Revisión: un perfil sin permiso da 404; el revisor rechaza (con aviso) y aprueba (con aviso).
    const rev = await person("rev");
    expect((await call("GET", "/v1/revision/planes", ana.token)).status).toBe(404);
    const conn = createDb(databaseUrl);
    try {
      await new DrizzlePlanRepository(conn.db).addReviewer(rev.profileId);
    } finally {
      await conn.close();
    }
    const queue = ReviewQueueSchema.parse(
      (await ok("GET", "/v1/revision/planes", rev.token)).json(),
    );
    expect(queue.plans.map((p) => p.id)).toContain(draft.planId);
    expect(
      (
        await call("POST", `/v1/revision/planes/${draft.planId}/rechazar`, rev.token, {
          reasons: [],
          note: null,
        })
      ).status,
    ).toBe(400);
    const rejected = MyPlanSchema.parse(
      (
        await ok("POST", `/v1/revision/planes/${draft.planId}/rechazar`, rev.token, {
          reasons: [
            { reason: "missing_prices", stopIds: [planStop] },
            { reason: "photos_not_own", mediaIds: [sent.cover?.id ?? ""] },
          ],
          note: "Faltan precios",
        })
      ).json(),
    );
    expect(rejected.status).toBe("rejected");
    expect(rejected.rejection?.reasons[1]?.media).toEqual([
      { mediaId: sent.cover?.id, stopId: planStop },
    ]);
    const mine = MyPlanListSchema.parse((await ok("GET", "/v1/mis-planes", ana.token)).json());
    expect(mine.plans.find((p) => p.id === draft.planId)?.rejection?.note).toBe("Faltan precios");
    // Lo que pide la app para publicar: el viaje de origen y el presupuesto (con los gastos reales).
    expect(mine.plans.find((p) => p.id === draft.planId)?.sourceTripId).toBe(trip.id);
    const budget = await ok(
      "GET",
      `/v1/mis-planes/${draft.planId}/borrador/presupuesto`,
      ana.token,
    );
    expect(budget.json()).toEqual({ perPersonPerDayEur: null });
    // Con un gasto del viaje: 400 € entre las dos personas y los días que dura.
    const travelers = TravelersSchema.parse(
      (await ok("GET", `${base}/viajeros`, ana.token)).json(),
    );
    const participants = travelers.members.map((m) => m.participantId);
    await ok("POST", `${base}/gastos`, ana.token, {
      description: "Hotel",
      category: "lodging",
      amount: { amountMinor: 40_000, currency: "EUR" },
      spentAt: "2027-10-14T19:00:00.000Z",
      paidBy: travelers.members.find((m) => m.name === "ana")?.participantId,
      stopId: null,
      split: { mode: "equal", participants },
    });
    const spent = await ok("GET", `/v1/mis-planes/${draft.planId}/borrador/presupuesto`, ana.token);
    expect(participants).toHaveLength(2);
    expect(spent.json()).toEqual({ perPersonPerDayEur: Math.round(400 / 2 / trip.dayCount) });
    await ok("POST", `/v1/mis-planes/${draft.planId}/enviar`, ana.token, { confirmed: true });
    expect(
      (await ok("POST", `/v1/revision/planes/${draft.planId}/aprobar`, rev.token)).status,
    ).toBe(200);
    const notices = (await ok("GET", "/v1/notificaciones", ana.token)).json() as {
      items: { type: string }[];
    };
    expect(notices.items.map((n) => n.type)).toEqual(
      expect.arrayContaining(["plan_rejected", "plan_approved"]),
    );
    expect(planKeys()).toHaveLength(2);

    // Fase 6c: la nota del tramo va del borrador a la ficha y, al usar el plan, a la parada.
    const published = PlanSchema.parse((await ok("GET", `/v1/planes/${draft.planId}`)).json());
    expect(published.itinerary[0]?.stops[0]?.travelToNext?.note).toBe("Autobús 205");
    const used = (
      await ok("POST", `/v1/planes/${draft.planId}/usar`, ana.token, {
        trip: { arrivalDate: "2027-12-10" },
        startDay: 1,
      })
    ).json() as { tripId: string };
    createdTrips.push(used.tripId);
    const usedStops = stopsOf((await ok("GET", `/v1/viajes/${used.tripId}`, ana.token)).json());
    expect(usedStops.map((s) => s.travelNote)).toEqual(["Autobús 205", null]);
    expect(usedStops[0]?.notes).toContain("Después:");
    // Una parada suelta llevada a mi día no se lleva la nota del tramo.
    await ok(
      "POST",
      `/v1/planes/${draft.planId}/paradas/${published.itinerary[0]?.stops[0]?.id ?? ""}/a-mi-dia`,
      ana.token,
      { tripId: used.tripId, dayNumber: 1 },
    );
    const withAlone = stopsOf((await ok("GET", `/v1/viajes/${used.tripId}`, ana.token)).json());
    expect(withAlone.map((s) => s.travelNote)).toEqual(["Autobús 205", null, null]);
    expect(withAlone.at(-1)?.notes).not.toContain("Después:");

    // Criterio 11: borrar la foto del viaje que hace de portada no rompe el plan publicado, ni
    // borrar el viaje entero: la imagen y la miniatura de la portada siguen saliendo (200).
    const cover = PlanSchema.parse((await ok("GET", `/v1/planes/${draft.planId}`)).json()).cover;
    expect(cover?.kind).toBe("photo");
    const coverServed = async () => {
      for (const variant of ["imagen", "miniatura"]) {
        const res = await call(
          "GET",
          `/v1/planes/${draft.planId}/medios/${cover?.id ?? ""}/${variant}`,
        );
        expect(res.status).toBe(200);
        expect(res.bytes.byteLength).toBeGreaterThan(0);
      }
    };
    await coverServed();
    await ok("DELETE", `${base}/fotos/${keep}`, tom.token);
    expect(
      fileStorage.keys().filter((k) => k.startsWith(`trips/${trip.id}/photos/${keep}`)),
    ).toEqual([]);
    await coverServed();
    await ok("DELETE", base, ana.token);
    expect((await call("GET", base, ana.token)).status).toBe(404);
    await coverServed();
    expect(PlanSchema.parse((await ok("GET", `/v1/planes/${draft.planId}`)).json()).cover?.id).toBe(
      cover?.id,
    );
    const listed = async () =>
      PlanListSchema.parse((await ok("GET", "/v1/planes?q=kioto")).json()).plans.map((p) => p.id);
    expect(await listed()).toContain(draft.planId);
    const second = DraftSchema.parse(
      (await ok("POST", `/v1/mis-planes/${draft.planId}/nueva-version`, ana.token)).json(),
    );
    expect(second.version).toBe(2);
    // Sin el viaje ni su foto: la versión nueva lleva la foto publicada como foto del plan.
    expect(second.selection).toHaveLength(1);
    expect(second.selection[0]?.source.kind).toBe("plan");
    expect(planKeys()).toHaveLength(2);
    expect(fileStorage.keys().filter((k) => k.startsWith(`plans/${draft.planId}/2/`))).toHaveLength(
      2,
    );
    expect(PlanSchema.parse((await ok("GET", `/v1/planes/${draft.planId}`)).json()).version).toBe(
      1,
    );
    expect((await ok("GET", `/v1/planes/${draft.planId}`)).text).not.toContain("sourceStopId");
    expect(
      (await call("POST", `/v1/mis-planes/${draft.planId}/nueva-version`, ana.token)).status,
    ).toBe(409);
    await ok("POST", `/v1/mis-planes/${draft.planId}/ocultar`, ana.token);
    expect(await listed()).not.toContain(draft.planId);
    expect((await call("GET", `/v1/planes/${draft.planId}`)).status).toBe(404);
    await ok("POST", `/v1/mis-planes/${draft.planId}/mostrar`, ana.token);
    expect(await listed()).toContain(draft.planId);

    // La versión 2 se envía y se aprueba sin el viaje (borrado): la foto sigue y la 1 se borra.
    expect(
      MyPlanSchema.parse(
        (
          await ok("POST", `/v1/mis-planes/${draft.planId}/enviar`, ana.token, { confirmed: true })
        ).json(),
      ).hasDraftVersion,
    ).toBe(true);
    await ok("POST", `/v1/revision/planes/${draft.planId}/aprobar`, rev.token);
    const v2 = PlanSchema.parse((await ok("GET", `/v1/planes/${draft.planId}`)).json());
    expect(v2.version).toBe(2);
    expect(v2.media).toHaveLength(1);
    expect(planKeys()).toEqual([]);
    for (const variant of ["imagen", "miniatura"]) {
      expect(
        (await call("GET", `/v1/planes/${draft.planId}/medios/${v2.cover?.id ?? ""}/${variant}`))
          .status,
      ).toBe(200);
    }

    // Un plan que nunca se publicó se borra con sus fotos.
    const other = await newTrip(ana.token);
    await ok("POST", `${other.base}/paradas`, ana.token, {
      place: PLACE("Gion", 35.0),
      dayNumber: 1,
    });
    const otherDraft = DraftSchema.parse(
      (await ok("POST", "/v1/mis-planes", ana.token, { tripId: other.trip.id })).json(),
    );
    createdPlans.push(otherDraft.planId);

    // Con una copia difuminada, la original no se guarda como «sin personas»; la ficha pública no
    // dice de qué foto sale.
    const original = "01900000-0000-7000-8000-00000000fd03";
    const originalForm = photoForm(original);
    const otherStops = otherDraft.itinerary[0]?.stops ?? [];
    originalForm.set("stopId", otherStops[0]?.sourceStopId ?? "");
    await ok("POST", `${other.base}/fotos`, ana.token, originalForm);
    const blurredForm = photoForm("01900000-0000-7000-8000-00000000fd04");
    blurredForm.delete("dayNumber");
    blurredForm.set("stopId", otherStops[0]?.id ?? "");
    blurredForm.set("blurredFrom", original);
    const copyId = (
      (
        await ok(
          "POST",
          `/v1/mis-planes/${otherDraft.planId}/borrador/fotos`,
          ana.token,
          blurredForm,
        )
      ).json() as { mediaId: string }
    ).mediaId;
    // La subida usa el id del cliente: repetirla igual (la respuesta se perdió) devuelve la misma
    // foto sin crear otra; el mismo id con otra cosa es 409.
    expect(copyId).toBe("01900000-0000-7000-8000-00000000fd04");
    const replay = await call(
      "POST",
      `/v1/mis-planes/${otherDraft.planId}/borrador/fotos`,
      ana.token,
      blurredForm,
    );
    expect(replay.status).toBe(201);
    expect(JSON.parse(replay.text)).toEqual({ mediaId: copyId });
    const changed = photoForm("01900000-0000-7000-8000-00000000fd04");
    changed.delete("dayNumber");
    changed.set("stopId", otherStops[0]?.id ?? "");
    changed.set("blurredFrom", original);
    changed.set("width", "1024");
    const conflict = await call(
      "POST",
      `/v1/mis-planes/${otherDraft.planId}/borrador/fotos`,
      ana.token,
      changed,
    );
    expect(conflict.status).toBe(409);
    expect(JSON.parse(conflict.text)).toMatchObject({ error: { code: "ID_CONFLICT" } });
    const exposed = await call("PUT", `/v1/mis-planes/${otherDraft.planId}/borrador`, ana.token, {
      step: otherDraft.step,
      details: otherDraft.details,
      itinerary: otherDraft.itinerary,
      peopleConfirmed: otherDraft.peopleConfirmed,
      selection: [
        {
          stopId: otherStops[0]?.id,
          source: { kind: "trip", mediaId: original },
          position: 0,
          people: "none",
        },
      ],
    });
    expect(exposed.status).toBe(422);
    expect(JSON.parse(exposed.text)).toMatchObject({ error: { code: "PLAN_ORIGINAL_BLURRED" } });
    const reread = DraftSchema.parse(
      (await ok("GET", `/v1/mis-planes/${otherDraft.planId}/borrador`, ana.token)).json(),
    );
    expect(reread.blurredCopies).toEqual([{ mediaId: copyId, blurredFrom: original }]);
    expect((await ok("GET", `/v1/planes/${draft.planId}`, ana.token)).text).not.toContain(
      "blurredFrom",
    );

    expect((await call("DELETE", `/v1/mis-planes/${otherDraft.planId}`, ana.token)).status).toBe(
      204,
    );
    expect(
      (await call("GET", `/v1/mis-planes/${otherDraft.planId}/borrador`, ana.token)).status,
    ).toBe(404);
  });

  it("a new version keeps the published photos (also blurred) without the trip, and trips and places made from v1 keep their stop", async () => {
    const ana = await person("ana");
    const tom = await person("tom");
    const bea = await person("bea");
    const { trip, base } = await newTrip(ana.token);
    await join(base, ana.token, tom.token);
    const added = await ok("POST", `${base}/paradas`, ana.token, {
      place: PLACE("Kiyomizu-dera", 34.99),
      dayNumber: 1,
      startTime: "08:30",
      durationMinutes: 90,
      estimatedCost: { amountMinor: 400, currency: "EUR" },
      notes: null,
    });
    const tripStop = stopsOf(added.json())[0]?.id ?? "";
    const jpeg = (size: number, fill: number) => {
      const bytes = new Uint8Array(size).fill(fill);
      bytes.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46, 0xff, 0xda, 0x00, 0x02]);
      return bytes;
    };
    const photoForm = (id: string, stopId: string, fill: number) => {
      const fd = new FormData();
      fd.append("id", id);
      fd.append("stopId", stopId);
      fd.append("width", "2048");
      fd.append("height", "1536");
      fd.append("image", new File([jpeg(2000, fill)], "foto.jpg", { type: "image/jpeg" }));
      fd.append("thumb", new File([jpeg(300, fill)], "mini.jpg", { type: "image/jpeg" }));
      return fd;
    };
    // Una foto del grupo (de Tom) y una con caras (de Ana) que se publica difuminada.
    const group = crypto.randomUUID();
    const faces = crypto.randomUUID();
    const groupForm = photoForm(group, tripStop, 4);
    groupForm.append("dayNumber", "1");
    await ok("POST", `${base}/fotos`, tom.token, groupForm);
    const facesForm = photoForm(faces, tripStop, 5);
    facesForm.append("dayNumber", "1");
    await ok("POST", `${base}/fotos`, ana.token, facesForm);

    const created = DraftSchema.parse(
      (await ok("POST", "/v1/mis-planes", ana.token, { tripId: trip.id })).json(),
    );
    createdPlans.push(created.planId);
    const planId = created.planId;
    const v1Stop = created.itinerary[0]?.stops[0]?.id ?? "";
    const blurredForm = photoForm(crypto.randomUUID(), v1Stop, 6);
    blurredForm.set("blurredFrom", faces);
    const blurred = (
      (
        await ok("POST", `/v1/mis-planes/${planId}/borrador/fotos`, ana.token, blurredForm)
      ).json() as {
        mediaId: string;
      }
    ).mediaId;
    const details = {
      ...created.details,
      summary: "Un día entre templos de madera y callejones de piedra.",
      categories: ["cultura"],
      tips: ["Madruga.", "Lleva efectivo.", "Descálzate en los templos."],
    };
    await ok("PUT", `/v1/mis-planes/${planId}/borrador`, ana.token, {
      step: 4,
      peopleConfirmed: true,
      itinerary: created.itinerary.map((d) => ({
        ...d,
        stops: d.stops.map((st) => ({ ...st, tip: "Entra por la puerta norte." })),
      })),
      details,
      selection: [
        { stopId: v1Stop, source: { kind: "trip", mediaId: group }, position: 0, people: "none" },
        {
          stopId: v1Stop,
          source: { kind: "plan", mediaId: blurred },
          position: 1,
          people: "blurred",
        },
      ],
    });
    await ok("POST", `/v1/mis-planes/${planId}/enviar`, ana.token, { confirmed: true });
    const rev = await person("rev");
    const conn = createDb(databaseUrl);
    try {
      await new DrizzlePlanRepository(conn.db).addReviewer(rev.profileId);
    } finally {
      await conn.close();
    }
    await ok("POST", `/v1/revision/planes/${planId}/aprobar`, rev.token);
    const v1 = PlanSchema.parse((await ok("GET", `/v1/planes/${planId}`)).json());
    expect(v1.media).toHaveLength(2);
    expect(v1.itinerary[0]?.stops[0]?.originStopId).toBe(v1Stop);

    // Bea mete la versión 1 en un viaje suyo y guarda la parada como lugar.
    const used = (
      (
        await ok("POST", `/v1/planes/${planId}/usar`, bea.token, {
          trip: { arrivalDate: "2027-11-02" },
          startDay: 1,
        })
      ).json() as { tripId: string }
    ).tripId;
    createdTrips.push(used);
    const beaTrip = TripSchema.parse((await ok("GET", `/v1/viajes/${used}`, bea.token)).json());
    const copied = beaTrip.days[0]?.stops[0];
    expect(copied?.sourcePlan).toMatchObject({ planId, version: 1, stopId: v1Stop });
    const place = SavedPlaceSchema.parse(
      (await ok("POST", "/v1/guardados/lugares", bea.token, { planId, stopId: v1Stop })).json(),
    );

    // Se borra el viaje de origen (con sus fotos): la versión nueva no depende de él.
    await ok("DELETE", base, ana.token);
    const second = DraftSchema.parse(
      (await ok("POST", `/v1/mis-planes/${planId}/nueva-version`, ana.token)).json(),
    );
    const v2Stop = second.itinerary[0]?.stops[0]?.id ?? "";
    expect(v2Stop).not.toBe(v1Stop);
    expect(second.selection.map((it) => [it.source.kind, it.people])).toEqual([
      ["plan", "none"],
      ["plan", "blurred"],
    ]);
    const blurredV2 = second.selection[1]?.source.mediaId ?? "";
    expect(second.blurredCopies).toContainEqual({ mediaId: blurredV2, blurredFrom: faces });
    expect(second.tripCopies).toEqual([
      expect.objectContaining({
        mediaId: second.selection[0]?.source.mediaId,
        sourceMediaId: group,
      }),
    ]);
    // La original de la difuminada, «sin personas»: sigue sin poder publicarse.
    const update = {
      step: 4,
      peopleConfirmed: true,
      itinerary: second.itinerary,
      details: second.details,
    };
    const exposed = await call("PUT", `/v1/mis-planes/${planId}/borrador`, ana.token, {
      ...update,
      selection: [
        ...second.selection,
        { stopId: v2Stop, source: { kind: "trip", mediaId: faces }, position: 2, people: "none" },
      ],
    });
    expect(exposed.status).toBe(422);
    expect(JSON.parse(exposed.text)).toMatchObject({
      error: { code: "PLAN_ORIGINAL_BLURRED", details: { mediaIds: [faces] } },
    });
    // Se envía sin el viaje, se aprueba y la difuminada sale difuminada (sus bytes).
    await ok("PUT", `/v1/mis-planes/${planId}/borrador`, ana.token, {
      ...update,
      selection: second.selection,
    });
    await ok("POST", `/v1/mis-planes/${planId}/enviar`, ana.token, { confirmed: true });
    await ok("POST", `/v1/revision/planes/${planId}/aprobar`, rev.token);
    const v2 = PlanSchema.parse((await ok("GET", `/v1/planes/${planId}`)).json());
    expect(v2.version).toBe(2);
    expect(v2.media.map((m) => m.stopId)).toEqual([v2Stop, v2Stop]);
    const blurredFile = await call("GET", `/v1/planes/${planId}/medios/${blurredV2}/imagen`);
    expect(blurredFile.status).toBe(200);
    expect(blurredFile.bytes[100]).toBe(6);
    expect(fileStorage.keys().filter((k) => k.startsWith(`plans/${planId}/1/`))).toEqual([]);

    // El viaje de Bea (hecho con la 1) encuentra su parada en la 2 por el linaje: fotos y consejo.
    const lineage = v2.itinerary[0]?.stops.find(
      (st) => st.originStopId === copied?.sourcePlan?.stopId,
    );
    expect(lineage?.id).toBe(v2Stop);
    expect(lineage?.tip).toBe("Entra por la puerta norte.");
    expect(v2.media.filter((m) => m.stopId === lineage?.id)).toHaveLength(2);
    // Y su lugar guardado no se duplica al guardar la parada de la versión 2.
    const again = SavedPlaceSchema.parse(
      (await ok("POST", "/v1/guardados/lugares", bea.token, { planId, stopId: v2Stop })).json(),
    );
    expect(again.id).toBe(place.id);
  });

  it("uses a plan in a trip on one connection: fit, roles, a new trip, uses, add-to-day and account deletion", async () => {
    const ana = await person("ana");
    const zoe = await person("zoe");
    const sam = await person("sam");
    const viewer = await person("viewer");
    const spender = await person("spender");
    const conn = createDb(databaseUrl);
    const built = buildPlan({
      title: "Kioto en 4 días",
      city: "Kioto",
      country: "JP",
      days: 4,
      authorKind: "profile",
      authorProfileId: zoe.profileId,
    });
    createdPlans.push(built.plan.id);
    try {
      const repo = new DrizzlePlanRepository(conn.db);
      await repo.insert(built.plan, built.versions);
      await reindexPlan({ plans: repo, search: new PostgresSearchIndex(conn.db) }, built.plan.id);
      const key = `plans/${built.plan.id}/1/${crypto.randomUUID()}`;
      await new DrizzlePlanMediaRepository(conn.db).insertMany([
        {
          id: crypto.randomUUID(),
          planId: built.plan.id,
          version: 1,
          stopId: null,
          kind: "photo",
          storageKey: key,
          thumbOrPosterKey: `${key}-thumb`,
          width: 10,
          height: 10,
          durationSeconds: null,
          size: 3,
          position: 0,
          sourceMediaId: null,
          blurredFrom: null,
          people: "none",
          createdAt: new Date(),
        },
      ]);
      for (const k of [key, `${key}-thumb`]) {
        await fileStorage.put(k, new Uint8Array(3).buffer, { contentType: "image/jpeg", size: 3 });
      }
    } finally {
      await conn.close();
    }
    const planId = built.plan.id;
    const planKeys = () => fileStorage.keys().filter((k) => k.startsWith(`plans/${planId}/`));
    expect(planKeys()).toHaveLength(2);
    const version = built.versions[0];
    const usar = (body: unknown, token = ana.token) =>
      call("POST", `/v1/planes/${planId}/usar`, token, body);

    // Un viaje de 4 días (14 a 17) y otro de 3: el plan de 4 días solo cabe en el primero.
    const four = await newTrip(ana.token);
    const three = await ok("POST", "/v1/viajes", ana.token, {
      ...TRIP,
      endDate: "2027-10-16",
    });
    const threeTrip = TripSchema.parse(three.json());
    createdTrips.push(threeTrip.id);
    const refused = await usar({ trip: { tripId: threeTrip.id }, startDay: 1 });
    expect(refused.status).toBe(422);
    expect(JSON.parse(refused.text)).toMatchObject({ error: { code: "PLAN_DOES_NOT_FIT" } });
    expect(
      TripSchema.parse((await ok("GET", `/v1/viajes/${threeTrip.id}`, ana.token)).json()).stopCount,
    ).toBe(0);
    const late = await usar({ trip: { tripId: four.trip.id }, startDay: 2 });
    expect(late.status).toBe(422);

    // Los roles del viaje: un viewer y un spender no pueden meter el plan (403); quien no está, 404.
    for (const [who, role] of [
      [viewer, "viewer"],
      [spender, "spender"],
    ] as const) {
      const link = (
        await ok("PUT", `${four.base}/invitaciones/enlace`, ana.token, { role })
      ).json() as { url: string };
      await ok(
        "POST",
        `/v1/invitaciones/${link.url.slice(link.url.lastIndexOf("/") + 1)}/aceptar`,
        who.token,
      );
      expect((await usar({ trip: { tripId: four.trip.id }, startDay: 1 }, who.token)).status).toBe(
        403,
      );
    }
    expect((await usar({ trip: { tripId: four.trip.id }, startDay: 1 }, sam.token)).status).toBe(
      404,
    );

    // Un viajero sí puede; las paradas llevan sourcePlan y el viaje, su plan.
    await join(four.base, ana.token, sam.token);
    const used = await usar({ trip: { tripId: four.trip.id }, startDay: 1 }, sam.token);
    expect(used.status).toBe(201);
    const after = TripSchema.parse((await ok("GET", four.base, ana.token)).json());
    expect(after.days.map((d) => d.stops.length)).toEqual([3, 1, 1, 1]);
    const first = after.days[0]?.stops[0];
    expect(first?.sourcePlan).toMatchObject({
      planId,
      version: 1,
      stopId: version?.itinerary[0]?.stops[0]?.id,
    });
    expect(first?.notes).toContain(version?.itinerary[0]?.stops[0]?.whatToDo);
    expect(after.plan).toEqual({ planId, title: "Kioto en 4 días", authorName: "zoe" });
    const uses = async () =>
      PlanSchema.parse((await ok("GET", `/v1/planes/${planId}`)).json()).uses;
    expect(await uses()).toBe(1);

    // «Nuevo viaje» con fecha de llegada, y otra vez en el mismo viaje: un uso por viaje.
    const fresh = JSON.parse(
      (await usar({ trip: { arrivalDate: "2027-11-01" }, startDay: 1 })).text,
    ) as {
      tripId: string;
    };
    createdTrips.push(fresh.tripId);
    expect(await uses()).toBe(2);
    const newTripView = TripSchema.parse(
      (await ok("GET", `/v1/viajes/${fresh.tripId}`, ana.token)).json(),
    );
    expect(newTripView).toMatchObject({ endDate: "2027-11-04", stopCount: 6, myRole: "organizer" });
    await ok("POST", `/v1/planes/${planId}/usar`, ana.token, {
      trip: { tripId: fresh.tripId },
      startDay: 1,
    });
    expect(await uses()).toBe(2);
    // Borrar ese viaje borra su uso (planes.plan_uses) pero no baja la cuenta del plan.
    const usesOf = async (tripId: string) => {
      const check = createDb(databaseUrl);
      try {
        const rows = await check.db.execute(
          `select count(*)::int as n from planes.plan_uses where trip_id = '${tripId}'`,
        );
        return rows[0] as { n: number };
      } finally {
        await check.close();
      }
    };
    expect(await usesOf(fresh.tripId)).toEqual({ n: 1 });
    await ok("DELETE", `/v1/viajes/${fresh.tripId}`, ana.token);
    expect(await usesOf(fresh.tripId)).toEqual({ n: 0 });
    expect(await uses()).toBe(2);

    // Con la misma Idempotency-Key, repetir no crea otro viaje (tabla `planes.use_requests`).
    const once = () =>
      call(
        "POST",
        `/v1/planes/${planId}/usar`,
        ana.token,
        { trip: { arrivalDate: "2027-12-01" }, startDay: 1 },
        { "idempotency-key": "0b0f7a52-6a4e-4d2c-9a1f-000000000001" },
      );
    const [one, two] = [await once(), await once()];
    expect([one.status, two.status]).toEqual([201, 201]);
    expect(JSON.parse(two.text)).toEqual(JSON.parse(one.text));
    createdTrips.push((JSON.parse(one.text) as { tripId: string }).tripId);
    expect(await uses()).toBe(3);

    // Una parada suelta a mi día; no cuenta como uso.
    const stop = version?.itinerary[1]?.stops[0];
    expect(
      (
        await call("POST", `/v1/planes/${planId}/paradas/${stop?.id ?? ""}/a-mi-dia`, ana.token, {
          tripId: threeTrip.id,
          dayNumber: 2,
        })
      ).status,
    ).toBe(201);
    expect(await uses()).toBe(3);

    // Al borrar la cuenta de la autora se va el plan y las paradas copiadas se quedan.
    expect((await call("GET", `/v1/planes/${planId}`)).status).toBe(200);
    await ok("DELETE", "/v1/perfil/yo", zoe.token, { confirmation: "ELIMINAR" });
    expect((await call("GET", `/v1/planes/${planId}`)).status).toBe(404);
    const kept = TripSchema.parse((await ok("GET", four.base, ana.token)).json());
    expect(kept.days[0]?.stops[0]?.sourcePlan?.planId).toBe(planId);
    // Foco: sus ficheros y filas de medios se van, y su nombre ya no está en el viaje de otra persona.
    expect(planKeys()).toEqual([]);
    const after2 = createDb(databaseUrl);
    try {
      const rows = await after2.db.execute(
        `select count(*)::int as n from medios.plan_media where plan_id = '${planId}'`,
      );
      expect((rows as unknown as { n: number }[])[0]?.n).toBe(0);
    } finally {
      await after2.close();
    }
    expect(kept.plan).toEqual({
      planId,
      title: "Kioto en 4 días",
      authorName: ANONYMOUS_MEMBER_NAME,
    });
  });

  it("keeps one copy of the photos when a plan is submitted twice at the same time", async () => {
    const ana = await person("ana");
    const tom = await person("tom");
    const { trip, base } = await newTrip(ana.token);
    await join(base, ana.token, tom.token);
    const added = await ok("POST", `${base}/paradas`, ana.token, {
      place: PLACE("Kinkaku-ji", 35.04),
      dayNumber: 1,
      startTime: "09:30",
      durationMinutes: 60,
      estimatedCost: { amountMinor: 0, currency: "EUR" },
      notes: null,
    });
    const stop = stopsOf(added.json())[0]?.id ?? "";
    const fd = new FormData();
    const photoId = "01900000-0000-7000-8000-00000000fd11";
    fd.append("id", photoId);
    fd.append("dayNumber", "1");
    fd.append("stopId", stop);
    fd.append("width", "2048");
    fd.append("height", "1536");
    const bytes = new Uint8Array(2000).fill(3);
    bytes.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46, 0xff, 0xda, 0x00, 0x02]);
    fd.append("image", new File([bytes], "foto.jpg", { type: "image/jpeg" }));
    fd.append("thumb", new File([bytes.slice(0, 300)], "mini.jpg", { type: "image/jpeg" }));
    await ok("POST", `${base}/fotos`, tom.token, fd);
    const draft = DraftSchema.parse(
      (await ok("POST", "/v1/mis-planes", ana.token, { tripId: trip.id })).json(),
    );
    createdPlans.push(draft.planId);
    const planStop = draft.itinerary[0]?.stops[0]?.id ?? "";
    await ok("PUT", `/v1/mis-planes/${draft.planId}/borrador`, ana.token, {
      step: 4,
      peopleConfirmed: false,
      itinerary: draft.itinerary,
      details: {
        ...draft.details,
        summary: "Un día entre templos, bosques de bambú y tiendas de té.",
        categories: ["cultura"],
        tips: ["Madruga.", "Lleva efectivo.", "Descálzate en los templos."],
      },
      selection: [
        {
          stopId: planStop,
          source: { kind: "trip", mediaId: photoId },
          position: 0,
          people: "none",
        },
      ],
    });
    const send = () =>
      call("POST", `/v1/mis-planes/${draft.planId}/enviar`, ana.token, { confirmed: true });
    const results = await Promise.all([send(), send()]);
    const statuses = results.map((r) => r.status).sort();
    // Uno gana; el otro, 409 (ya en revisión) o, si llegó tarde, también 409.
    expect(statuses).toEqual([200, 409]);
    // Ni se pierde la copia del ganador ni se duplica.
    const keys = fileStorage.keys().filter((k) => k.startsWith(`plans/${draft.planId}/1/`));
    expect(keys).toHaveLength(2);
  });

  it("reads a ticket on one connection, counts it and gives it back on a provider failure", async () => {
    const ana = await person("ana");
    const { base } = await newTrip(ana.token);
    const image = { imageBase64: btoa("ticket"), mimeType: "image/jpeg" };
    const first = await ok("POST", `${base}/tickets`, ana.token, image);
    expect(JSON.parse(first.text)).toEqual({
      amount: { amountMinor: 5600, currency: "JPY" },
      merchant: "Ramen",
      date: "2026-12-19",
    });
    receiptOcr.failWith503();
    try {
      const down = await call("POST", `${base}/tickets`, ana.token, image);
      expect(down.status).toBe(503);
      expect(JSON.parse(down.text)).toMatchObject({ error: { code: "RECEIPT_UNAVAILABLE" } });
    } finally {
      receiptOcr.recover();
    }
    await ok("POST", `${base}/tickets`, ana.token, image);
  });

  it("saves plans and places and shares trip lists on one connection (max: 1)", async () => {
    const ana = await person("ana");
    const tom = await person("tom");
    const built = buildPlan({ title: "Guardable", city: "Lisboa" });
    createdPlans.push(built.plan.id);
    const conn = createDb(databaseUrl);
    try {
      await new DrizzlePlanRepository(conn.db).insert(built.plan, built.versions);
    } finally {
      await conn.close();
    }
    const stop = (built.versions[0] as (typeof built.versions)[0]).itinerary[0]?.stops[0];
    if (!stop) throw new Error("el plan de prueba no tiene paradas");

    await ok("PUT", `/v1/guardados/planes/${built.plan.id}`, ana.token);
    await ok("PUT", `/v1/guardados/planes/${built.plan.id}`, ana.token);
    expect(
      SavedPlanListSchema.parse(
        (await ok("GET", "/v1/guardados/planes", ana.token)).json(),
      ).plans.map((p) => p.id),
    ).toEqual([built.plan.id]);
    expect(
      PlanSchema.parse((await ok("GET", `/v1/planes/${built.plan.id}`, ana.token)).json()).saved,
    ).toBe(true);
    expect(
      PlanSchema.parse((await ok("GET", `/v1/planes/${built.plan.id}`, tom.token)).json()).saved,
    ).toBe(false);

    const place = SavedPlaceSchema.parse(
      (
        await ok("POST", "/v1/guardados/lugares", ana.token, {
          planId: built.plan.id,
          stopId: stop.id,
        })
      ).json(),
    );
    expect(place).toMatchObject({ name: stop.name, planTitle: "Guardable" });

    const { trip, base } = await newTrip(ana.token);
    await join(base, ana.token, tom.token);
    const list = SavedListSchema.parse(
      (
        await ok("POST", "/v1/guardados/listas", ana.token, {
          name: "Grupo",
          visibility: "trip",
          tripId: trip.id,
        })
      ).json(),
    );
    await ok("POST", `/v1/guardados/listas/${list.id}/elementos`, ana.token, { placeId: place.id });
    await ok("POST", `/v1/guardados/listas/${list.id}/elementos`, tom.token, {
      planId: built.plan.id,
    });
    expect(
      SavedListSchema.parse((await ok("GET", `/v1/guardados/listas/${list.id}`, tom.token)).json())
        .items,
    ).toHaveLength(2);
    expect(
      SavedListSchema.parse((await ok("GET", `/v1/guardados/listas/${list.id}`, tom.token)).json())
        .mine,
    ).toBe(false);
    expect(list.mine).toBe(true);

    // «Descargar mis datos» lleva lo guardado: los planes, los lugares y las listas.
    const exported = DataExportSchema.parse(
      (await ok("GET", "/v1/perfil/yo/datos", ana.token)).json(),
    );
    expect(exported.guardados).toMatchObject({
      plans: [built.plan.id],
      places: [{ id: place.id, name: stop.name, planId: built.plan.id }],
      lists: [
        {
          name: "Grupo",
          visibility: "trip",
          items: [
            { planId: null, placeId: place.id },
            { planId: built.plan.id, placeId: null },
          ],
        },
      ],
    });

    await ok("POST", `${base}/salir`, tom.token, {});
    expect((await call("GET", `/v1/guardados/listas/${list.id}`, tom.token)).status).toBe(404);

    await ok("DELETE", base, ana.token);
    const kept = SavedListSchema.parse(
      (await ok("GET", `/v1/guardados/listas/${list.id}`, ana.token)).json(),
    );
    expect(kept).toMatchObject({ visibility: "private", tripId: null });

    await ok("DELETE", `/v1/guardados/lugares/${place.id}`, ana.token);
    expect(
      SavedListSchema.parse((await ok("GET", `/v1/guardados/listas/${list.id}`, ana.token)).json())
        .items,
    ).toHaveLength(1);
  });

  it("deletes a trip's videos, memories and group lists when its only owner deletes the account", async () => {
    const ana = await person("ana");
    const { trip, base } = await newTrip(ana.token);
    const added = await ok("POST", `${base}/paradas`, ana.token, {
      place: PLACE("A", 35.01),
      dayNumber: 2,
    });
    const stopId = stopsOf(added.json())[0]?.id ?? "";
    const poster = new Uint8Array(32).fill(5);
    poster.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46, 0xff, 0xda, 0x00, 0x02]);
    const videoId = "01900000-0000-7000-8000-00000000fd01";
    await ok("POST", `${base}/recuerdos`, ana.token, {
      id: "01900000-0000-7000-8000-00000000fd02",
      note: "Atardecer",
      dayNumber: 2,
      stopId,
      visibility: "group",
    });
    const fd = new FormData();
    fd.append("memoryId", "01900000-0000-7000-8000-00000000fd02");
    fd.append("id", videoId);
    fd.append("dayNumber", "2");
    fd.append("stopId", stopId);
    fd.append("durationSeconds", "4");
    fd.append("width", "1280");
    fd.append("height", "720");
    fd.append("poster", new File([poster], "p.jpg", { type: "image/jpeg" }));
    await ok("POST", `${base}/videos`, ana.token, fd);
    const sent = await call(
      "PUT",
      `${base}/videos/${videoId}/video`,
      ana.token,
      fakeVideo({ durationSeconds: 3 }),
      { "content-type": "video/mp4" },
    );
    expect(sent.status).toBe(200);
    expect(fileStorage.keys().filter((k) => k.startsWith(`trips/${trip.id}/videos/`))).not.toEqual(
      [],
    );
    const deleted = await call("DELETE", "/v1/perfil/yo", ana.token, { confirmation: "ELIMINAR" });
    expect(deleted.status).toBe(204);
    expect(fileStorage.keys().filter((k) => k.startsWith(`trips/${trip.id}/`))).toEqual([]);
    const check = createDb(databaseUrl);
    try {
      for (const table of ["videos", "memories", "photos"]) {
        const rows = await check.db.execute(
          `select id from medios.${table} where trip_id = '${trip.id}'`,
        );
        expect(rows.length).toBe(0);
      }
    } finally {
      await check.close();
    }
  });

  it("reviews a plan used in a trip that started today, with a copied album photo, on one connection", async () => {
    const ana = await person("ana");
    const tom = await person("tom");
    const leo = await person("leo");
    const zoe = await person("zoe");
    const built = buildPlan({
      title: "Kioto en 3 días",
      city: "Kioto",
      country: "JP",
      days: 3,
      authorKind: "profile",
      authorProfileId: zoe.profileId,
    });
    createdPlans.push(built.plan.id);
    const conn = createDb(databaseUrl);
    try {
      const repo = new DrizzlePlanRepository(conn.db);
      await repo.insert(built.plan, built.versions);
      await reindexPlan({ plans: repo, search: new PostgresSearchIndex(conn.db) }, built.plan.id);
    } finally {
      await conn.close();
    }
    const planId = built.plan.id;
    // El viaje empieza hoy en Kioto (Asia/Tokyo), aunque en UTC aún pueda ser ayer.
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo" }).format(new Date());
    const end = new Date(Date.parse(`${today}T12:00:00Z`) + 2 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    const trip = TripSchema.parse(
      (
        await ok("POST", "/v1/viajes", ana.token, { ...TRIP, startDate: today, endDate: end })
      ).json(),
    );
    createdTrips.push(trip.id);
    const base = `/v1/viajes/${trip.id}`;
    expect(trip.timeZone).toBe("Asia/Tokyo");
    await join(base, ana.token, tom.token);
    const viewerLink = (
      await ok("PUT", `${base}/invitaciones/enlace`, ana.token, { role: "viewer" })
    ).json() as { url: string };
    await ok(
      "POST",
      `/v1/invitaciones/${viewerLink.url.slice(viewerLink.url.lastIndexOf("/") + 1)}/aceptar`,
      leo.token,
    );
    await ok("POST", `/v1/planes/${planId}/usar`, ana.token, {
      trip: { tripId: trip.id },
      startDay: 1,
    });

    // Tom sube una foto al álbum; Ana la elige para su reseña (se copia).
    const jpeg = new Uint8Array(64).fill(5);
    jpeg.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46, 0xff, 0xda, 0x00, 0x02]);
    const fd = new FormData();
    fd.append("id", crypto.randomUUID());
    fd.append("width", "2048");
    fd.append("height", "1536");
    fd.append("image", new File([jpeg], "foto.jpg", { type: "image/jpeg" }));
    fd.append("thumb", new File([jpeg], "mini.jpg", { type: "image/jpeg" }));
    const photo = PhotoSchema.parse((await ok("POST", `${base}/fotos`, tom.token, fd)).json());

    const reviews = `/v1/planes/${planId}/resenas`;
    const content = { stars: 4, tags: ["exact_times"], text: "Muy bien", media: [] };
    const list = ReviewListSchema.parse((await ok("GET", reviews, ana.token)).json());
    expect(list.permission).toMatchObject({
      allowed: true,
      trip: { tripId: trip.id, startDate: today },
    });
    const created = await call("POST", reviews, ana.token, {
      ...content,
      tripId: trip.id,
      media: [{ kind: "trip", photoId: photo.id, people: "none" }],
    });
    expect(created.status).toBe(201);
    const review = ReviewSchema.parse(created.json());
    expect(review.media).toHaveLength(1);
    const mediaId = review.media[0]?.id ?? "";
    const served = await call("GET", `/v1/resenas/${review.id}/fotos/${mediaId}/main`);
    expect(served.status).toBe(200);
    expect(served.bytes).toEqual(jpeg);

    // «Solo ver» no reseña.
    const refused = await call("POST", reviews, leo.token, { ...content, tripId: trip.id });
    expect(refused.status).toBe(403);
    expect(refused.json()).toMatchObject({ error: { code: "REVIEW_NOT_ALLOWED" } });

    // Dos «Publicar reseña» a la vez dejan una sola fila.
    const both = await Promise.all([
      call("POST", reviews, tom.token, { ...content, tripId: trip.id }),
      call("POST", reviews, tom.token, { ...content, tripId: trip.id }),
    ]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(both.find((r) => r.status === 409)?.json()).toMatchObject({
      error: { code: "ALREADY_REVIEWED" },
    });
    const check = createDb(databaseUrl);
    try {
      const rows = await check.db.execute(
        `select id from comunidad.reviews where plan_id = '${planId}' and author_profile_id = '${tom.profileId}'`,
      );
      expect(rows.length).toBe(1);
    } finally {
      await check.close();
    }
    const after = ReviewListSchema.parse((await ok("GET", reviews)).json());
    expect(after.summary).toMatchObject({ average: 4, count: 2 });
  });
  it("removes from a review the blurred copy of an album photo when its owner deletes the account, on one connection", async () => {
    const ana = await person("ana");
    const tom = await person("tom");
    const zoe = await person("zoe");
    const built = buildPlan({
      title: "Kioto en 3 días",
      city: "Kioto",
      country: "JP",
      days: 3,
      authorKind: "profile",
      authorProfileId: zoe.profileId,
    });
    createdPlans.push(built.plan.id);
    const conn = createDb(databaseUrl);
    try {
      const repo = new DrizzlePlanRepository(conn.db);
      await repo.insert(built.plan, built.versions);
      await reindexPlan({ plans: repo, search: new PostgresSearchIndex(conn.db) }, built.plan.id);
    } finally {
      await conn.close();
    }
    const planId = built.plan.id;
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo" }).format(new Date());
    const end = new Date(Date.parse(`${today}T12:00:00Z`) + 2 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    const trip = TripSchema.parse(
      (
        await ok("POST", "/v1/viajes", ana.token, { ...TRIP, startDate: today, endDate: end })
      ).json(),
    );
    createdTrips.push(trip.id);
    const base = `/v1/viajes/${trip.id}`;
    await join(base, ana.token, tom.token);
    await ok("POST", `/v1/planes/${planId}/usar`, ana.token, {
      trip: { tripId: trip.id },
      startDay: 1,
    });

    // Tom y Ana suben una foto cada uno al álbum del viaje.
    const jpeg = new Uint8Array(64).fill(5);
    jpeg.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46, 0xff, 0xda, 0x00, 0x02]);
    const files = (fd: FormData) => {
      fd.append("image", new File([jpeg], "foto.jpg", { type: "image/jpeg" }));
      fd.append("thumb", new File([jpeg], "mini.jpg", { type: "image/jpeg" }));
      return fd;
    };
    const albumPhoto = async (token: string) => {
      const fd = new FormData();
      fd.append("id", crypto.randomUUID());
      fd.append("width", "2048");
      fd.append("height", "1536");
      return PhotoSchema.parse((await ok("POST", `${base}/fotos`, token, files(fd))).json());
    };
    const tomPhoto = await albumPhoto(tom.token);
    const anaPhoto = await albumPhoto(ana.token);

    // Ana difumina la foto de Tom y sube además una de su galería.
    const upload = async (blurredFrom: string | null) => {
      const fd = new FormData();
      const id = crypto.randomUUID();
      fd.append("id", id);
      fd.append("width", "800");
      fd.append("height", "600");
      fd.append("people", blurredFrom === null ? "none" : "blurred");
      if (blurredFrom !== null) fd.append("blurredFrom", blurredFrom);
      const res = await call("POST", `/v1/planes/${planId}/resenas/fotos`, ana.token, files(fd));
      return { id, res };
    };
    // Una foto que no es de su viaje no vale como origen.
    const stranger = await upload(crypto.randomUUID());
    expect(stranger.res.status).toBe(403);
    expect(stranger.res.json()).toMatchObject({ error: { code: "FORBIDDEN" } });
    const blurred = await upload(tomPhoto.id);
    expect(blurred.res.status).toBe(201);
    const gallery = await upload(null);
    expect(gallery.res.status).toBe(201);

    const created = await call("POST", `/v1/planes/${planId}/resenas`, ana.token, {
      tripId: trip.id,
      stars: 5,
      tags: [],
      text: "Precioso",
      media: [
        { kind: "trip", photoId: anaPhoto.id, people: "none" },
        { kind: "upload", mediaId: blurred.id },
        { kind: "upload", mediaId: gallery.id },
      ],
    });
    expect(created.status).toBe(201);
    const review = ReviewSchema.parse(created.json());
    const [fromAlbum = "", , fromGallery = ""] = review.media.map((m) => m.id);
    expect(review.media.map((m) => m.id)).toEqual([fromAlbum, blurred.id, gallery.id]);
    const reviewKeys = (mediaId: string) =>
      fileStorage.keys().filter((k) => k.startsWith(`reviews/${review.id}/${mediaId}/`));
    expect(reviewKeys(blurred.id)).toHaveLength(2);

    // Tom borra su cuenta: la copia difuminada de su foto se va (fila y ficheros); lo demás, no.
    await ok("DELETE", "/v1/perfil/yo", tom.token, { confirmation: "ELIMINAR" });
    const after = ReviewListSchema.parse((await ok("GET", `/v1/planes/${planId}/resenas`)).json());
    expect(after.reviews.find((r) => r.id === review.id)?.media.map((m) => m.id)).toEqual([
      fromAlbum,
      fromGallery,
    ]);
    expect(reviewKeys(blurred.id)).toEqual([]);
    expect(reviewKeys(fromAlbum)).toHaveLength(2);
    expect(reviewKeys(fromGallery)).toHaveLength(2);
    const check = createDb(databaseUrl);
    try {
      const rows = await check.db.execute(
        `select id from comunidad.review_media where id = '${blurred.id}'`,
      );
      expect(rows.length).toBe(0);
    } finally {
      await check.close();
    }
  });

  it("shows the creator page with the rating after a review and a public list without its removed plan, on one connection", async () => {
    const ana = await person("ana");
    const tom = await person("tom");
    const zoe = await person("zoe");
    const lisboa = buildPlan({
      title: "Lisboa en 3 días",
      city: "Lisboa",
      country: "PT",
      uses: 2,
      authorKind: "profile",
      authorProfileId: zoe.profileId,
    });
    const oporto = buildPlan({
      title: "Oporto",
      city: "Oporto",
      country: "PT",
      authorKind: "profile",
      authorProfileId: zoe.profileId,
    });
    const roma = buildPlan({
      title: "Roma",
      city: "Roma",
      country: "IT",
      uses: 9,
      status: "removed",
      publishedVersion: 1,
      authorKind: "profile",
      authorProfileId: zoe.profileId,
    });
    const conn = createDb(databaseUrl);
    try {
      const repo = new DrizzlePlanRepository(conn.db);
      for (const built of [lisboa, oporto, roma]) {
        createdPlans.push(built.plan.id);
        await repo.insert(built.plan, built.versions);
        await reindexPlan({ plans: repo, search: new PostgresSearchIndex(conn.db) }, built.plan.id);
      }
    } finally {
      await conn.close();
    }
    const creator = `/v1/creadores/${zoe.profileId}`;
    const before = CreatorPageSchema.parse((await ok("GET", creator)).json());
    expect(before).toMatchObject({
      username: null,
      counters: { plans: 2, travelers: 2 },
      places: { countries: 1, cities: 2 },
      rating: { average: null, count: 0 },
      lists: [],
    });

    // Ana usa Lisboa en un viaje que empieza hoy y lo reseña: la página refleja la nota.
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo" }).format(new Date());
    const end = new Date(Date.parse(`${today}T12:00:00Z`) + 2 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    const trip = TripSchema.parse(
      (
        await ok("POST", "/v1/viajes", ana.token, { ...TRIP, startDate: today, endDate: end })
      ).json(),
    );
    createdTrips.push(trip.id);
    await ok("POST", `/v1/planes/${lisboa.plan.id}/usar`, ana.token, {
      trip: { tripId: trip.id },
      startDay: 1,
    });
    const created = await call("POST", `/v1/planes/${lisboa.plan.id}/resenas`, ana.token, {
      tripId: trip.id,
      stars: 5,
      tags: [],
      text: null,
      media: [],
    });
    expect(created.status).toBe(201);
    await ok("PUT", `/v1/creadores-ocultos/${zoe.profileId}`, tom.token);
    const rated = CreatorPageSchema.parse((await ok("GET", creator, tom.token)).json());
    expect(rated).toMatchObject({
      rating: { average: 5, count: 1 },
      counters: { plans: 2, travelers: 3 },
      hiddenByMe: true,
    });

    // «Perfil público» encendido: su @usuario y su lista pública, sin el plan retirado.
    const me = (await ok("GET", "/v1/perfil/yo", zoe.token)).json() as { username: string };
    expect((await call("GET", `/v1/perfil/${me.username}`)).status).toBe(404);
    const body = { name: "Portugal", visibility: "public", tripId: null };
    const refused = await call("POST", "/v1/guardados/listas", zoe.token, body);
    expect(refused.status).toBe(409);
    expect(refused.json()).toMatchObject({ error: { code: "PROFILE_NOT_PUBLIC" } });
    const turnOn = (publicProfile: boolean) =>
      ok("PATCH", "/v1/perfil/yo", zoe.token, { preferences: { privacy: { publicProfile } } });
    await turnOn(true);
    const list = SavedListSchema.parse(
      (await ok("POST", "/v1/guardados/listas", zoe.token, body)).json(),
    );
    for (const planId of [roma.plan.id, lisboa.plan.id]) {
      await ok("POST", `/v1/guardados/listas/${list.id}/elementos`, zoe.token, { planId });
    }
    const shown = PublicListSchema.parse((await ok("GET", `/v1/listas/${list.id}`)).json());
    expect(shown.items.map((i) => (i.type === "plan" ? i.plan.id : i.place.id))).toEqual([
      lisboa.plan.id,
    ]);
    expect(shown.owner.profileLink).toEqual({ username: me.username, profileId: zoe.profileId });
    const byName = CreatorPageSchema.parse((await ok("GET", `/v1/perfil/${me.username}`)).json());
    expect(byName.lists).toEqual([{ id: list.id, name: "Portugal", cover: null, itemCount: 1 }]);

    // Apagarlo deja la lista en «Solo yo»: su enlace y la página por @usuario dan 404.
    await turnOn(false);
    expect((await call("GET", `/v1/listas/${list.id}`)).status).toBe(404);
    expect((await call("GET", `/v1/perfil/${me.username}`)).status).toBe(404);
    const mine = SavedListSchema.parse(
      (await ok("GET", `/v1/guardados/listas/${list.id}`, zoe.token)).json(),
    );
    expect(mine.visibility).toBe("private");
  });

  it("asks for «Plan probado» with GPS photos, the reviewer sees the evidence and grants it; hidden creators leave the list, on one connection", async () => {
    const ana = await person("ana");
    const tom = await person("tom");
    const rev = await person("rev");
    const { trip, base } = await newTrip(ana.token);
    const added = await ok("POST", `${base}/paradas`, ana.token, {
      place: PLACE("Kinkaku-ji", 35.04),
      dayNumber: 1,
      startTime: "09:30",
      durationMinutes: 60,
      estimatedCost: { amountMinor: 0, currency: "EUR" },
      notes: null,
    });
    const tripStop = stopsOf(added.json())[0]?.id ?? "";
    const jpeg = new Uint8Array(400).fill(3);
    jpeg.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46, 0xff, 0xda, 0x00, 0x02]);
    const fd = new FormData();
    const photoId = crypto.randomUUID();
    fd.append("id", photoId);
    fd.append("takenAt", `${TRIP.startDate}T10:15`);
    fd.append("dayNumber", "1");
    fd.append("stopId", tripStop);
    fd.append("placedBy", "gps");
    fd.append("width", "2048");
    fd.append("height", "1536");
    fd.append("image", new File([jpeg], "foto.jpg", { type: "image/jpeg" }));
    fd.append("thumb", new File([jpeg], "mini.jpg", { type: "image/jpeg" }));
    const uploaded = await ok("POST", `${base}/fotos`, ana.token, fd);
    expect(uploaded.text).not.toContain("gps");

    const draft = DraftSchema.parse(
      (await ok("POST", "/v1/mis-planes", ana.token, { tripId: trip.id })).json(),
    );
    createdPlans.push(draft.planId);
    expect(draft.badgeRequested).toBe(false);
    const planStop = draft.itinerary[0]?.stops[0]?.id ?? "";
    const saved = DraftSchema.parse(
      (
        await ok("PUT", `/v1/mis-planes/${draft.planId}/borrador`, ana.token, {
          step: draft.step,
          peopleConfirmed: draft.peopleConfirmed,
          itinerary: draft.itinerary,
          details: {
            ...draft.details,
            summary: "Un día entre templos dorados y jardines de musgo.",
            categories: ["cultura"],
            tips: ["Madruga.", "Lleva efectivo.", "Descálzate en los templos."],
          },
          selection: [
            {
              stopId: planStop,
              source: { kind: "trip", mediaId: photoId },
              position: 0,
              people: "none",
            },
          ],
          badgeRequested: true,
        })
      ).json(),
    );
    expect(saved.badgeRequested).toBe(true);
    await ok("POST", `/v1/mis-planes/${draft.planId}/enviar`, ana.token, { confirmed: true });

    const conn = createDb(databaseUrl);
    try {
      await new DrizzlePlanRepository(conn.db).addReviewer(rev.profileId);
    } finally {
      await conn.close();
    }
    const review = ReviewPlanSchema.parse(
      (await ok("GET", `/v1/revision/planes/${draft.planId}`, rev.token)).json(),
    );
    expect(review.badge).toEqual({
      requested: true,
      current: false,
      evidence: {
        stops: [
          {
            stopId: planStop,
            name: "Kinkaku-ji",
            tripPhotos: 1,
            datedInTrip: 1,
            placedByGps: 1,
          },
        ],
        days: [{ dayNumber: 1, plannedMinutes: 60, availableMinutes: 870 }],
        summary: { stopsWithEvidence: 1, totalStops: 1 },
      },
    });
    const approve = `/v1/revision/planes/${draft.planId}/aprobar`;
    expect((await call("POST", approve, rev.token)).status).toBe(400);
    const approved = MyPlanSchema.parse(
      (await ok("POST", approve, rev.token, { badge: { grant: true, reason: null } })).json(),
    );
    expect(approved).toMatchObject({ status: "published", verified: true });
    expect((await noticesOf(ana.token, "plan_approved")).length).toBe(1);

    // La tarjeta lleva la insignia y la nota vacía; los filtros van contra plan_search.
    const idsOf = async (query: string, token?: string) =>
      PlanListSchema.parse((await ok("GET", `/v1/planes?${query}`, token)).json()).plans.map(
        (p) => p.id,
      );
    const card = PlanListSchema.parse(
      (await ok("GET", "/v1/planes?q=templos&verified=true")).json(),
    ).plans.find((p) => p.id === draft.planId);
    expect(card).toMatchObject({ verified: true, rating: { average: null, count: 0 } });
    expect(card?.author.profileLink).toEqual({ username: null, profileId: ana.profileId });
    // `verified=false` no filtra (como `destacados=false`): «Solo Plan probado» apagado.
    expect(await idsOf("q=templos&verified=false")).toContain(draft.planId);
    expect(await idsOf("q=templos&minRating=1")).not.toContain(draft.planId);
    expect(await idsOf("q=templos&order=best_rated")).toContain(draft.planId);

    // Tom oculta a Ana: ya no la ve, ni buscando; sin sesión, sí.
    expect((await call("PUT", `/v1/creadores-ocultos/${ana.profileId}`, tom.token)).status).toBe(
      204,
    );
    expect(await idsOf("q=templos", tom.token)).not.toContain(draft.planId);
    expect(await idsOf("q=templos")).toContain(draft.planId);
  });

  it("reports, moderates from the queue and sends a stop notice, on one connection", async () => {
    const ana = await person("ana");
    const tom = await person("tom");
    const zoe = await person("zoe");
    const rev = await person("rev");
    const kioto = buildPlan({
      title: "Kioto en 3 días",
      city: "Kioto",
      country: "JP",
      authorKind: "profile",
      authorProfileId: zoe.profileId,
      stopNames: ["Fushimi Inari"],
    });
    const conn = createDb(databaseUrl);
    try {
      const repo = new DrizzlePlanRepository(conn.db);
      createdPlans.push(kioto.plan.id);
      await repo.insert(kioto.plan, kioto.versions);
      await reindexPlan({ plans: repo, search: new PostgresSearchIndex(conn.db) }, kioto.plan.id);
      await repo.addReviewer(rev.profileId);
    } finally {
      await conn.close();
    }
    const planId = kioto.plan.id;
    const stopId = kioto.versions[0]?.itinerary[0]?.stops[0]?.id ?? "";

    // Ana usa el plan en un viaje que empieza hoy, lo reseña y avisa de un cambio en una parada.
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo" }).format(new Date());
    const end = new Date(Date.parse(`${today}T12:00:00Z`) + 2 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    const trip = TripSchema.parse(
      (
        await ok("POST", "/v1/viajes", ana.token, { ...TRIP, startDate: today, endDate: end })
      ).json(),
    );
    createdTrips.push(trip.id);
    await ok("POST", `/v1/planes/${planId}/usar`, ana.token, {
      trip: { tripId: trip.id },
      startDay: 1,
    });
    const review = ReviewSchema.parse(
      (
        await ok("POST", `/v1/planes/${planId}/resenas`, ana.token, {
          tripId: trip.id,
          stars: 1,
          tags: [],
          text: "No vayáis",
          media: [],
        })
      ).json(),
    );
    const notice = await call("POST", `/v1/planes/${planId}/paradas/${stopId}/aviso`, ana.token, {
      kind: "hours",
      text: "Cierra a las 17",
    });
    expect(notice.status).toBe(201);
    expect(StopNoticeSchema.parse(notice.json())).toMatchObject({ planId, stopId, kind: "hours" });
    const stranger = await call("POST", `/v1/planes/${planId}/paradas/${stopId}/aviso`, tom.token, {
      kind: "hours",
    });
    expect(stranger.status).toBe(403);

    // Tom y Zoe denuncian la reseña; Tom, también el plan, y dos veces a la vez: una sola fila.
    for (const who of [tom, zoe]) {
      const res = await call("POST", "/v1/denuncias", who.token, {
        targetType: "review",
        targetId: review.id,
        reason: "offensive",
      });
      expect(res.status).toBe(201);
    }
    const planReport = { targetType: "plan", targetId: planId, reason: "false_info" };
    const both = await Promise.all([
      call("POST", "/v1/denuncias", tom.token, planReport),
      call("POST", "/v1/denuncias", tom.token, planReport),
    ]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 201]);
    expect(ReportSchema.parse(both[0].json()).id).toBe(ReportSchema.parse(both[1].json()).id);

    // La bandeja agrupa y cuenta, sin quién denunció; a quien no es revisora, 404.
    expect((await call("GET", "/v1/revision/denuncias", zoe.token)).status).toBe(404);
    const res = await ok("GET", "/v1/revision/denuncias", rev.token);
    expect(res.text).not.toContain(tom.profileId);
    expect(res.text).not.toContain(zoe.profileId);
    const mine = ModerationQueueSchema.parse(res.json()).items.filter((i) => i.planId === planId);
    expect(mine.map((i) => [i.targetKey, i.count, i.preview])).toEqual([
      [`review:${review.id}`, 2, "No vayáis"],
      [`plan:${planId}`, 1, "Kioto en 3 días"],
    ]);

    // Ocultar la reseña: deja de contar en la nota.
    await ok("POST", `/v1/revision/denuncias/review:${review.id}`, rev.token, {
      action: "hide",
      reason: "personal",
    });
    const reviews = ReviewListSchema.parse(
      (await ok("GET", `/v1/planes/${planId}/resenas`)).json(),
    );
    expect(reviews.summary).toMatchObject({ average: null, count: 0 });

    // Retirar el plan: fuera de /v1/planes, y «Mostrar» da 409.
    await ok("POST", `/v1/revision/denuncias/plan:${planId}`, rev.token, {
      action: "hide",
      reason: "own",
    });
    expect(
      PlanListSchema.parse((await ok("GET", "/v1/planes?q=kioto")).json()).plans.map((p) => p.id),
    ).not.toContain(planId);
    expect((await call("POST", `/v1/mis-planes/${planId}/mostrar`, zoe.token)).status).toBe(409);
    const zoePlans = MyPlanListSchema.parse((await ok("GET", "/v1/mis-planes", zoe.token)).json());
    expect(zoePlans.plans.find((p) => p.id === planId)).toMatchObject({
      status: "removed",
      removal: { reason: "own" },
    });
    expect(JSON.stringify(zoePlans)).not.toContain(tom.profileId);
    const after = ModerationQueueSchema.parse(
      (await ok("GET", "/v1/revision/denuncias", rev.token)).json(),
    ).items.filter((i) => i.planId === planId);
    expect(after).toEqual([]);

    // Los avisos: la creadora sabe de la reseña, del cambio y de la retirada; cada autora, por qué
    // se retiró lo suyo; quien denunció, que se revisó. Nadie sabe quién denunció.
    expect((await noticesOf(zoe.token, "review_created")).map((n) => n.planId)).toEqual([planId]);
    // El aviso de cambio lleva lo que Ana escribió, pero nunca quién lo mandó.
    const stopNotices = await noticesOf(zoe.token, "stop_notice");
    expect(stopNotices).toEqual([
      expect.objectContaining({
        planId,
        tripName: "Kioto en 3 días",
        actorName: null,
        detail: expect.objectContaining({
          text: "Fushimi Inari",
          kind: "hours",
          stopId,
          note: "Cierra a las 17",
        }) as unknown,
      }),
    ]);
    expect(JSON.stringify(stopNotices)).not.toContain(ana.profileId);
    const moderatedFor = async (token: string) =>
      (await noticesOf(token, "content_moderated")).map((n) => [
        n.planId,
        n.detail?.kind,
        n.detail?.text,
      ]);
    expect(await moderatedFor(zoe.token)).toEqual([[planId, "plan", "own"]]);
    expect(await moderatedFor(ana.token)).toEqual([[planId, "review", "personal"]]);
    // Tom denunció dos cosas y Zoe una: un aviso por cosa decidida.
    expect(await noticesOf(tom.token, "report_resolved")).toHaveLength(2);
    expect(await noticesOf(zoe.token, "report_resolved")).toHaveLength(1);
    for (const who of [zoe, ana]) {
      const feed = (await ok("GET", "/v1/notificaciones", who.token)).text;
      expect(feed).not.toContain(tom.profileId);
    }
  });

  it("asks «¿Qué tal fue?» the day after a trip with a plan ends in Tokyo, once, on one connection", async () => {
    const ana = await person("ana");
    const tom = await person("tom");
    const zoe = await person("zoe");
    const built = buildPlan({
      title: "Nara en un día",
      city: "Nara",
      country: "JP",
      authorKind: "profile",
      authorProfileId: zoe.profileId,
    });
    createdPlans.push(built.plan.id);
    const conn = createDb(databaseUrl);
    try {
      const repo = new DrizzlePlanRepository(conn.db);
      await repo.insert(built.plan, built.versions);
      await reindexPlan({ plans: repo, search: new PostgresSearchIndex(conn.db) }, built.plan.id);
    } finally {
      await conn.close();
    }
    const planId = built.plan.id;
    const day = (offset: number, from: string) =>
      new Date(Date.parse(`${from}T12:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo" }).format(new Date());
    const end = day(2, today);
    const trip = TripSchema.parse(
      (
        await ok("POST", "/v1/viajes", ana.token, { ...TRIP, startDate: today, endDate: end })
      ).json(),
    );
    createdTrips.push(trip.id);
    expect(trip.timeZone).toBe("Asia/Tokyo");
    await join(`/v1/viajes/${trip.id}`, ana.token, tom.token);
    await ok("POST", `/v1/planes/${planId}/usar`, ana.token, {
      trip: { tripId: trip.id },
      startDay: 1,
    });
    const inTokyo = (date: string, time: string) => new Date(`${date}T${time}+09:00`);
    const promptsOf = async (token: string) =>
      (await noticesOf(token, "review_prompt")).filter((n) => n.planId === planId);

    // 23:50 del último día en Tokio: aún no. 00:10 del día siguiente: sí, y una sola vez.
    await sendReviewPromptsAt(inTokyo(end, "23:50:00"));
    expect(await promptsOf(ana.token)).toEqual([]);
    await sendReviewPromptsAt(inTokyo(day(1, end), "00:10:00"));
    await sendReviewPromptsAt(inTokyo(day(1, end), "01:00:00"));
    for (const who of [ana, tom]) {
      expect(await promptsOf(who.token)).toEqual([
        expect.objectContaining({ tripId: trip.id, planId, tripName: "Nara en un día" }),
      ]);
    }
    expect(await promptsOf(zoe.token)).toEqual([]);
  });

  it("deletes an account with its reviews, reports and the photos copied in another person's plan (R2 too), after exporting comunidad, on one connection", async () => {
    const ana = await person("ana");
    const tom = await person("tom");
    const zoe = await person("zoe");
    const rev = await person("rev");
    const kioto = buildPlan({
      title: "Kioto en 3 días",
      city: "Kioto",
      country: "JP",
      authorKind: "profile",
      authorProfileId: zoe.profileId,
    });
    const planId = kioto.plan.id;
    createdPlans.push(planId);
    const seed = createDb(databaseUrl);
    try {
      const repo = new DrizzlePlanRepository(seed.db);
      await repo.insert(kioto.plan, kioto.versions);
      await reindexPlan({ plans: repo, search: new PostgresSearchIndex(seed.db) }, planId);
      await repo.addReviewer(rev.profileId);
    } finally {
      await seed.close();
    }

    // Ana usa el plan en un viaje que empieza hoy en Kioto; Tom se une y sube una foto al álbum.
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo" }).format(new Date());
    const end = new Date(Date.parse(`${today}T12:00:00Z`) + 2 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    const trip = TripSchema.parse(
      (
        await ok("POST", "/v1/viajes", ana.token, { ...TRIP, startDate: today, endDate: end })
      ).json(),
    );
    createdTrips.push(trip.id);
    const base = `/v1/viajes/${trip.id}`;
    await join(base, ana.token, tom.token);
    await ok("POST", `/v1/planes/${planId}/usar`, ana.token, {
      trip: { tripId: trip.id },
      startDay: 1,
    });
    const jpeg = new Uint8Array(64).fill(7);
    jpeg.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46, 0xff, 0xda, 0x00, 0x02]);
    const fd = new FormData();
    fd.append("id", crypto.randomUUID());
    fd.append("width", "2048");
    fd.append("height", "1536");
    fd.append("image", new File([jpeg], "foto.jpg", { type: "image/jpeg" }));
    fd.append("thumb", new File([jpeg], "mini.jpg", { type: "image/jpeg" }));
    const photo = PhotoSchema.parse((await ok("POST", `${base}/fotos`, tom.token, fd)).json());

    // Su foto está copiada en la versión publicada del plan de Zoe, con sus ficheros.
    const copyId = crypto.randomUUID();
    const storageKey = `plans/${planId}/1/${copyId}`;
    const copy = {
      id: copyId,
      planId,
      version: 1,
      stopId: null,
      kind: "photo" as const,
      storageKey,
      thumbOrPosterKey: `${storageKey}-thumb`,
      width: 2048,
      height: 1536,
      durationSeconds: null,
      size: jpeg.byteLength,
      position: 0,
      sourceMediaId: photo.id,
      blurredFrom: null,
      people: "none" as const,
      createdAt: new Date(),
    };
    const media = createDb(databaseUrl);
    try {
      await new DrizzlePlanMediaRepository(media.db).insertMany([copy]);
    } finally {
      await media.close();
    }
    for (const key of [copy.storageKey, copy.thumbOrPosterKey]) {
      await fileStorage.put(key, jpeg.slice().buffer, {
        contentType: "image/jpeg",
        size: jpeg.byteLength,
      });
    }

    // Los dos reseñan; Tom denuncia el plan, la revisora lo descarta y Tom lo vuelve a denunciar.
    const reviews = `/v1/planes/${planId}/resenas`;
    const content = (stars: number) => ({
      tripId: trip.id,
      stars,
      tags: [],
      text: "Bien",
      media: [],
    });
    // Ana pone en su reseña la foto que Tom subió al álbum.
    const anaReview = ReviewSchema.parse(
      (
        await ok("POST", reviews, ana.token, {
          ...content(2),
          media: [{ kind: "trip", photoId: photo.id, people: "none" }],
        })
      ).json(),
    );
    const tomCopyId = anaReview.media[0]?.id ?? "";
    const tomCopyUrl = `/v1/resenas/${anaReview.id}/fotos/${tomCopyId}/main`;
    expect((await call("GET", tomCopyUrl)).status).toBe(200);
    const tomCopyKeys = () =>
      fileStorage.keys().filter((k) => k.startsWith(`reviews/${anaReview.id}/${tomCopyId}/`));
    expect(tomCopyKeys()).toHaveLength(2);
    const tomReview = ReviewSchema.parse((await ok("POST", reviews, tom.token, content(4))).json());
    // Tom avisa de un cambio en una parada y ya recibió «¿Qué tal fue?».
    const stopId = kioto.versions[0]?.itinerary[0]?.stops[0]?.id ?? "";
    await ok("POST", `/v1/planes/${planId}/paradas/${stopId}/aviso`, tom.token, {
      kind: "closed",
      text: "Cerrado por obras",
    });
    const prompts = createDb(databaseUrl);
    try {
      await new DrizzleReviewRepository(prompts.db).claimReviewPrompt({
        tripId: trip.id,
        planId,
        profileId: tom.profileId,
        sentAt: new Date(),
      });
    } finally {
      await prompts.close();
    }
    const report = { targetType: "plan", targetId: planId, reason: "false_info" };
    const first = ReportSchema.parse((await ok("POST", "/v1/denuncias", tom.token, report)).json());
    await ok("POST", `/v1/revision/denuncias/plan:${planId}`, rev.token, { action: "dismiss" });
    const again = await call("POST", "/v1/denuncias", tom.token, report);
    expect(again.status).toBe(201);
    expect(ReportSchema.parse(again.json()).id).not.toBe(first.id);
    expect((await call("POST", "/v1/denuncias", tom.token, report)).status).toBe(200);
    await ok("PUT", `/v1/creadores-ocultos/${zoe.profileId}`, tom.token);
    // Y deja una foto de reseña subida sin usar.
    const pending = new FormData();
    pending.append("id", crypto.randomUUID());
    pending.append("width", "800");
    pending.append("height", "600");
    pending.append("people", "none");
    pending.append("image", new File([jpeg], "foto.jpg", { type: "image/jpeg" }));
    pending.append("thumb", new File([jpeg], "mini.jpg", { type: "image/jpeg" }));
    await ok("POST", `${reviews}/fotos`, tom.token, pending);
    const pendingKeys = () =>
      fileStorage.keys().filter((k) => k.startsWith(`reviews/pending/${tom.profileId}/`));
    expect(pendingKeys()).toHaveLength(2);

    const exported = DataExportSchema.parse(
      (await ok("GET", "/v1/perfil/yo/datos", tom.token)).json(),
    );
    expect(exported.comunidad).toMatchObject({
      reviews: [{ id: tomReview.id, planId, stars: 4 }],
      reports: [
        { targetType: "plan", targetId: planId, status: "open" },
        { targetType: "plan", targetId: planId, status: "dismissed" },
      ],
      hiddenCreators: [{ profileId: zoe.profileId }],
      stopNotices: [{ planId, stopId, kind: "closed", text: "Cerrado por obras" }],
    });

    const deleted = await call("DELETE", "/v1/perfil/yo", tom.token, { confirmation: "ELIMINAR" });
    expect(deleted.status).toBe(204);

    // La nota queda con la de Ana y su denuncia sale de la bandeja.
    const list = ReviewListSchema.parse((await ok("GET", reviews)).json());
    expect(list.summary).toMatchObject({ average: 2, count: 1 });
    // La copia de su foto sale de la reseña de Ana (404 y fuera de R2); la reseña sigue.
    expect(list.reviews.find((r) => r.id === anaReview.id)?.media).toEqual([]);
    expect((await call("GET", tomCopyUrl)).status).toBe(404);
    expect(tomCopyKeys()).toEqual([]);
    const queue = ModerationQueueSchema.parse(
      (await ok("GET", "/v1/revision/denuncias", rev.token)).json(),
    );
    expect(queue.items.map((i) => i.targetKey)).not.toContain(`plan:${planId}`);

    // Su foto sale del plan de Zoe (fila y ficheros); el plan sigue publicado, con su nota.
    const ficha = PlanSchema.parse((await ok("GET", `/v1/planes/${planId}`)).json());
    expect(ficha.media).toEqual([]);
    expect(ficha.rating).toEqual({ average: 2, count: 1 });
    expect(fileStorage.keys()).not.toContain(copy.storageKey);
    expect(fileStorage.keys()).not.toContain(copy.thumbOrPosterKey);
    expect(pendingKeys()).toEqual([]);
    const check = createDb(databaseUrl);
    try {
      const count = async (query: string) =>
        Number(((await check.db.execute(query)) as unknown as { n: string }[])[0]?.n);
      expect(
        await count(`select count(*) as n from medios.plan_media where plan_id = '${planId}'`),
      ).toBe(0);
      expect(
        await count(
          `select count(*) as n from planes.plans where id = '${planId}' and status = 'published'`,
        ),
      ).toBe(1);
      for (const [table, column] of [
        ["comunidad.reviews", "author_profile_id"],
        ["comunidad.reports", "reporter_profile_id"],
        ["comunidad.hidden_creators", "profile_id"],
        ["comunidad.review_creations", "profile_id"],
        ["comunidad.review_media", "uploader_profile_id"],
        ["comunidad.stop_notices", "profile_id"],
        ["comunidad.review_prompts", "profile_id"],
      ] as const) {
        expect(
          await count(`select count(*) as n from ${table} where ${column} = '${tom.profileId}'`),
        ).toBe(0);
      }
    } finally {
      await check.close();
    }
    expect(await noticesOf(zoe.token, "media_removed_account_deleted")).toEqual([
      expect.objectContaining({
        planId,
        tripName: "Kioto en 3 días",
        detail: expect.objectContaining({ count: 1 }) as unknown,
      }),
    ]);
  });
});
