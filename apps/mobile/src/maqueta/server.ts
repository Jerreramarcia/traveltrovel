import type {
  AppNotification,
  Invitation,
  Place,
  Profile,
  Stop,
  StopCreate,
  StopPatch,
  Traveler,
  Trip,
  TripSummary,
} from "./types";
import {
  addDays,
  buildTrip,
  fixtureProfile,
  fixtureSession,
  fixtureGroups,
  fixtureNotifications,
  fixtureTrips,
  type GroupRecord,
  INVITATION_TOKENS,
  INVITER_FIRST_NAME,
  invitationUrl,
  KYOTO_PLACES,
  KYOTO_SEARCH_RESULTS,
  organizerOnly,
  travelBetween,
  TRIP_IDS,
} from "./fixtures";
import { registerCartera } from "./cartera";
import { createCommunity, registerComunidad } from "./comunidad";
import { registerGastos } from "./gastos";
import { registerGuardados } from "./guardados";
import { registerMedios } from "./medios";
import { fixturePlans, registerPlanes } from "./planes";
import { registerPublicar } from "./publicar";
import { registerUsePlan } from "./usePlan";

// Servidor falso de la maqueta: enruta por "MÉTODO /v1/ruta/:param", guarda el estado en memoria
// y responde con la forma de los esquemas de `@app/contracts`. No valida cuerpos: solo sirve
// para ver las pantallas con datos.

type Params = Record<string, string>;
type Context = { params: Params; body: Record<string, unknown>; query: URLSearchParams };
type Handler = (context: Context) => Response;

export type MaquetaServer = (request: Request) => Promise<Response>;

function json(status: number, body?: unknown): Response {
  return body === undefined
    ? new Response(null, { status })
    : new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
      });
}

function errorResponse(status: number, code: string, details?: Record<string, unknown>): Response {
  return json(status, {
    error: { code, message: "Respuesta de la maqueta", ...(details ? { details } : {}) },
  });
}

const notFound = () => errorResponse(404, "NOT_FOUND");

function summarize(trip: Trip): TripSummary {
  return {
    id: trip.id,
    name: trip.name,
    destination: trip.destination,
    timeZone: trip.timeZone,
    startDate: trip.startDate,
    endDate: trip.endDate,
    status: trip.status,
    archived: trip.archived,
    dayCount: trip.dayCount,
    stopCount: trip.stopCount,
    myRole: trip.myRole,
    currency: "EUR",
  };
}

/** Recalcula posiciones, traslados y contadores de un viaje tras tocar sus paradas. */
function normalize(trip: Trip): Trip {
  const days = trip.days.map((day) => ({
    ...day,
    stops: day.stops.map((stop, position, all): Stop => {
      const previous = position === 0 ? undefined : all[position - 1];
      return {
        ...stop,
        dayNumber: day.dayNumber,
        position,
        travelFromPrevious:
          previous === undefined ? null : travelBetween(previous.place, stop.place),
      };
    }),
  }));
  return {
    ...trip,
    days,
    stopCount: days.reduce((sum, day) => sum + day.stops.length, 0),
  };
}

const DAY_MS = 86_400_000;

function daysBetween(start: string, end: string): number {
  return (
    Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / DAY_MS) + 1
  );
}

export function createMaquetaServer(
  now: Date = new Date(),
  options: { sinViajes?: boolean; errorServidor?: boolean; revisor?: boolean } = {},
): MaquetaServer {
  const trips = new Map<string, Trip>(
    (options.sinViajes === true ? [] : fixtureTrips(now)).map((trip) => [trip.id, trip]),
  );
  let profile: Profile = fixtureProfile(now);
  const groups = fixtureGroups(now);
  let notifications: AppNotification[] = fixtureNotifications(now);
  let idCounter = 0;
  const newId = () => `d1000000-0000-4000-8000-${String(++idCounter).padStart(12, "0")}`;
  // Reseñas, nota, insignia y creadores ocultos: los leen también los planes y los guardados.
  const community = createCommunity(now);

  const routes: { method: string; segments: string[]; handler: Handler }[] = [];
  const route = (key: string, handler: Handler) => {
    const [method, path] = key.split(" ") as [string, string];
    routes.push({ method, segments: path.split("/"), handler });
  };

  const tripOr404 = (id: string | undefined, then: (trip: Trip) => Response): Response => {
    // `?error=servidor`: el viaje falla con un 500, para ver el estado de error.
    if (options.errorServidor === true) return errorResponse(500, "INTERNAL_ERROR");
    const trip = id === undefined ? undefined : trips.get(id);
    return trip === undefined ? notFound() : then(trip);
  };
  const save = (trip: Trip): Trip => {
    const next = normalize(trip);
    trips.set(next.id, next);
    return next;
  };

  // Sistema, legal e identidad: siempre con éxito.
  route("GET /v1/sistema/estado", () =>
    json(200, { status: "ok", minAppVersion: null, environment: "local" }),
  );
  route("GET /v1/legal/documentos", () =>
    json(200, {
      documents: [
        { id: "terminos-uso", version: "2026-12-19", title: "Términos de uso" },
        { id: "privacidad", version: "2026-12-19", title: "Política de privacidad" },
        { id: "mayoria-edad", version: "2026-12-19", title: "Soy mayor de 18 años" },
      ],
    }),
  );
  route("POST /v1/legal/aceptar", () => json(204));
  route("POST /v1/identidad/registro", () => json(202));
  route("POST /v1/identidad/verificar", () => json(200, fixtureSession(now)));
  route("POST /v1/identidad/reenviar-codigo", () => json(202));
  route("POST /v1/identidad/entrar", () => json(200, fixtureSession(now)));
  route("POST /v1/identidad/renovar", () => json(200, fixtureSession(now)));
  route("POST /v1/identidad/salir", () => json(204));
  route("POST /v1/identidad/recuperar", () => json(202));
  route("POST /v1/identidad/nueva-clave", () => json(204));
  route("POST /v1/identidad/cambiar-clave", () => json(200, fixtureSession(now)));
  route("GET /v1/identidad/cuentas", () => json(200, { methods: ["password"] }));
  route("DELETE /v1/identidad/cuentas/google", () => json(204));
  route("GET /v1/identidad/google/iniciar", () =>
    json(200, { url: "https://maqueta.invalid/google", challenge: "maqueta-challenge" }),
  );
  route("POST /v1/identidad/google/canjear", () => json(200, fixtureSession(now)));

  // Perfil.
  route("GET /v1/perfil/yo", () => json(200, profile));
  route("GET /v1/perfil/yo/datos", () =>
    json(200, {
      generatedAt: now.toISOString(),
      profile,
      preferences: profile.preferences,
      acceptances: [
        { document: "terminos-uso", version: "2026-12-19", acceptedAt: now.toISOString() },
      ],
      account: { email: profile.email, loginMethods: ["password"] },
      viajes: { trips: [...trips.values()].map((trip) => ({ ...trip })) },
      // `comunidad` se registra más abajo; la ruta se llama después.
      comunidad: comunidad.exportData(),
    }),
  );
  route("PATCH /v1/perfil/yo", ({ body }) => {
    const { preferences, ...rest } = body as Partial<Profile> & {
      preferences?: Record<string, unknown>;
    };
    const merged = { ...profile.preferences } as Record<string, unknown>;
    for (const [key, value] of Object.entries(preferences ?? {})) {
      const current = merged[key];
      merged[key] =
        typeof value === "object" && value !== null && !Array.isArray(value)
          ? { ...(current as object), ...value }
          : value;
    }
    profile = { ...profile, ...rest, preferences: merged as Profile["preferences"] };
    // Sin «Perfil público», mis listas públicas pasan a «Solo yo» (como la API).
    // `guardados` se registra más abajo; la ruta se llama después.
    if (!profile.preferences.privacy.publicProfile) guardados.makeMyPublicListsPrivate();
    return json(200, profile);
  });
  route("DELETE /v1/perfil/yo", () => json(204));

  // Lugares: respuestas fijas de Kioto.
  route("GET /v1/lugares/buscar", () => json(200, { places: KYOTO_SEARCH_RESULTS }));
  route("POST /v1/lugares/inverso", ({ body }) => {
    const lat = Number(body["lat"]);
    const lng = Number(body["lng"]);
    const place: Place = { ...KYOTO_PLACES.gion, lat, lng, source: "map" };
    return json(200, { place });
  });
  route("POST /v1/lugares/enlace", () =>
    json(200, { place: { ...KYOTO_PLACES.kiyomizu, source: "link" as const } }),
  );
  route("POST /v1/lugares/traslado", ({ body }) =>
    json(
      200,
      travelBetween(
        { lat: Number(body["fromLat"]), lng: Number(body["fromLng"]) },
        { lat: Number(body["toLat"]), lng: Number(body["toLng"]) },
      ),
    ),
  );

  // Viajes.
  route("GET /v1/viajes", () => json(200, { trips: [...trips.values()].map(summarize) }));
  route("POST /v1/viajes", ({ body }) => {
    const id = typeof body["id"] === "string" ? body["id"] : newId();
    const existing = trips.get(id);
    if (existing !== undefined) return json(200, existing);
    const startDate = String(body["startDate"]);
    const endDate = String(body["endDate"]);
    const destination = body["destination"] as Place;
    groups.set(id, { members: [organizerOnly(profile.name, newId())], pending: [], link: null });
    const created = save(
      buildTrip(
        {
          id,
          name: String(body["name"]),
          destination,
          timeZone: "Asia/Tokyo",
          startDate,
          endDate,
          archived: false,
          stopsByDay: {},
        },
        now,
      ),
    );
    return json(201, created);
  });
  route("GET /v1/viajes/:tripId", ({ params }) =>
    tripOr404(params["tripId"], (trip) => json(200, trip)),
  );
  route("PATCH /v1/viajes/:tripId", ({ params, body }) =>
    tripOr404(params["tripId"], (trip) => {
      const startDate = typeof body["startDate"] === "string" ? body["startDate"] : trip.startDate;
      const endDate = typeof body["endDate"] === "string" ? body["endDate"] : trip.endDate;
      const dayCount = daysBetween(startDate, endDate);
      const blocked = trip.days.filter((d) => d.dayNumber > dayCount && d.stops.length > 0);
      if (blocked.length > 0) {
        return errorResponse(409, "TRIP_DAYS_HAVE_STOPS", {
          days: blocked.map((d) => d.dayNumber),
        });
      }
      const days = Array.from({ length: dayCount }, (_, index) => ({
        dayNumber: index + 1,
        date: addDays(startDate, index),
        stops: trip.days[index]?.stops ?? [],
      }));
      const next = save({
        ...trip,
        name: typeof body["name"] === "string" ? body["name"] : trip.name,
        destination: (body["destination"] as Place | undefined) ?? trip.destination,
        startDate,
        endDate,
        dayCount,
        days,
      });
      return json(200, next);
    }),
  );
  route("DELETE /v1/viajes/:tripId", ({ params }) =>
    tripOr404(params["tripId"], (trip) => {
      trips.delete(trip.id);
      return json(204);
    }),
  );
  route("POST /v1/viajes/:tripId/archivar", ({ params }) =>
    tripOr404(params["tripId"], (trip) => json(200, save({ ...trip, archived: true }))),
  );
  route("POST /v1/viajes/:tripId/reabrir", ({ params }) =>
    tripOr404(params["tripId"], (trip) => json(200, save({ ...trip, archived: false }))),
  );
  route("POST /v1/viajes/:tripId/paradas", ({ params, body }) =>
    tripOr404(params["tripId"], (trip) => {
      const input = body as unknown as StopCreate;
      const day = trip.days.find((d) => d.dayNumber === input.dayNumber);
      if (day === undefined) return errorResponse(400, "INVALID_REQUEST");
      const stop: Stop = {
        id: input.id ?? newId(),
        dayNumber: day.dayNumber,
        position: day.stops.length,
        place: input.place,
        startTime: input.startTime ?? null,
        durationMinutes: input.durationMinutes ?? null,
        estimatedCost: input.estimatedCost ?? null,
        notes: input.notes ?? null,
        travelFromPrevious: null,
        travelNote: null,
        sourcePlan: null,
      };
      const days = trip.days.map((d) => (d === day ? { ...d, stops: [...d.stops, stop] } : d));
      return json(201, save({ ...trip, days }));
    }),
  );
  route("PATCH /v1/viajes/:tripId/paradas/:stopId", ({ params, body }) =>
    tripOr404(params["tripId"], (trip) => {
      const patch = body as unknown as StopPatch;
      const days = trip.days.map((d) => ({
        ...d,
        stops: d.stops.map((s) => (s.id === params["stopId"] ? { ...s, ...patch } : s)),
      }));
      return json(200, save({ ...trip, days }));
    }),
  );
  route("DELETE /v1/viajes/:tripId/paradas/:stopId", ({ params }) =>
    tripOr404(params["tripId"], (trip) => {
      const days = trip.days.map((d) => ({
        ...d,
        stops: d.stops.filter((s) => s.id !== params["stopId"]),
      }));
      return json(200, save({ ...trip, days }));
    }),
  );
  route("POST /v1/viajes/:tripId/paradas/:stopId/mover", ({ params, body }) =>
    tripOr404(params["tripId"], (trip) => {
      const moving = trip.days.flatMap((d) => d.stops).find((s) => s.id === params["stopId"]);
      if (moving === undefined) return notFound();
      const target = Number(body["dayNumber"]);
      if (!trip.days.some((d) => d.dayNumber === target))
        return errorResponse(400, "INVALID_REQUEST");
      const days = trip.days.map((d) => {
        const rest = d.stops.filter((s) => s.id !== moving.id);
        if (d.dayNumber !== target) return { ...d, stops: rest };
        rest.splice(Number(body["index"]), 0, moving);
        return { ...d, stops: rest };
      });
      return json(200, save({ ...trip, days }));
    }),
  );

  // Grupo: viajeros, invitaciones y personas sin cuenta. Todo vale: la maqueta no mira roles.
  const groupOf = (trip: Trip): GroupRecord => {
    const existing = groups.get(trip.id);
    if (existing !== undefined) return existing;
    const created: GroupRecord = {
      members: [organizerOnly(profile.name, newId())],
      pending: [],
      link: null,
    };
    groups.set(trip.id, created);
    return created;
  };
  let tokenCounter = 0;
  const newInvitation = (
    kind: Invitation["kind"],
    role: Invitation["role"],
    inviteeName: string | null,
  ): Invitation => ({
    id: newId(),
    kind,
    role,
    inviteeName,
    // 22 caracteres, como los tokens de verdad.
    url: invitationUrl(`maqueta${String(++tokenCounter).padStart(15, "0")}`),
    expiresAt: new Date(now.getTime() + 7 * 86_400_000).toISOString(),
  });
  const textOf = (value: unknown): string => (typeof value === "string" ? value.trim() : "");
  const asRole = (value: unknown): Invitation["role"] =>
    value === "viewer" || value === "spender" ? value : "traveler";

  route("GET /v1/viajes/:tripId/viajeros", ({ params }) =>
    tripOr404(params["tripId"], (trip) => {
      const group = groupOf(trip);
      return json(200, {
        members: group.members,
        pending: group.pending.map((invitation) => ({
          invitationId: invitation.id,
          inviteeName: invitation.inviteeName,
          role: invitation.role,
          expiresAt: invitation.expiresAt,
        })),
      });
    }),
  );
  route("GET /v1/viajes/:tripId/invitaciones", ({ params }) =>
    tripOr404(params["tripId"], (trip) => {
      const group = groupOf(trip);
      return json(200, { link: group.link, pending: group.pending });
    }),
  );
  route("PUT /v1/viajes/:tripId/invitaciones/enlace", ({ params, body }) =>
    tripOr404(params["tripId"], (trip) => {
      const group = groupOf(trip);
      const role = asRole(body["role"]);
      group.link =
        group.link === null ? newInvitation("link", role, null) : { ...group.link, role };
      return json(200, group.link);
    }),
  );
  route("POST /v1/viajes/:tripId/invitaciones/enlace/regenerar", ({ params }) =>
    tripOr404(params["tripId"], (trip) => {
      const group = groupOf(trip);
      group.link = newInvitation("link", group.link?.role ?? "traveler", null);
      return json(200, group.link);
    }),
  );
  route("POST /v1/viajes/:tripId/invitaciones", ({ params, body }) =>
    tripOr404(params["tripId"], (trip) => {
      const group = groupOf(trip);
      const invitation = newInvitation(
        "personal",
        asRole(body["role"]),
        textOf(body["inviteeName"]),
      );
      group.pending.push(invitation);
      return json(201, invitation);
    }),
  );
  route("DELETE /v1/viajes/:tripId/invitaciones/:invitationId", ({ params }) =>
    tripOr404(params["tripId"], (trip) => {
      const group = groupOf(trip);
      const before = group.pending.length;
      group.pending = group.pending.filter(
        (invitation) => invitation.id !== params["invitationId"],
      );
      return group.pending.length === before ? notFound() : json(204);
    }),
  );
  route("POST /v1/viajes/:tripId/viajeros/sin-cuenta", ({ params, body }) =>
    tripOr404(params["tripId"], (trip) => {
      const contact = typeof body["contact"] === "string" ? body["contact"].trim() : "";
      const guest: Traveler = {
        participantId: newId(),
        name: textOf(body["name"]),
        role: "guest",
        isMe: false,
        contact: contact === "" ? null : contact,
        claimedFromName: null,
      };
      groupOf(trip).members.push(guest);
      return json(201, guest);
    }),
  );
  route("PATCH /v1/viajes/:tripId/viajeros/:participantId", ({ params, body }) =>
    tripOr404(params["tripId"], (trip) => {
      const group = groupOf(trip);
      const member = group.members.find((m) => m.participantId === params["participantId"]);
      if (member === undefined) return notFound();
      const changed: Traveler = { ...member, role: asRole(body["role"]) };
      group.members = group.members.map((m) => (m === member ? changed : m));
      return json(200, changed);
    }),
  );
  route("DELETE /v1/viajes/:tripId/viajeros/:participantId", ({ params }) =>
    tripOr404(params["tripId"], (trip) => {
      const group = groupOf(trip);
      const guest = group.members.find(
        (m) => m.participantId === params["participantId"] && m.role === "guest",
      );
      if (guest === undefined) return notFound();
      group.members = group.members.filter((m) => m !== guest);
      return json(204);
    }),
  );

  registerGastos({
    route,
    tripOr404,
    membersOf: (trip) => groupOf(trip).members,
    reply: json,
    fail: errorResponse,
    newId,
    now,
  });

  registerCartera({
    route,
    tripOr404,
    trips: () => [...trips.values()],
    reply: json,
    fail: errorResponse,
    newId,
    now,
  });

  registerMedios({
    route,
    tripOr404,
    trips: () => [...trips.values()],
    reply: json,
    fail: errorResponse,
    newId,
    now,
  });

  // Planes públicos: sin sesión, igual que la API.
  const guardados = registerGuardados({
    route,
    reply: json,
    fail: errorResponse,
    newId,
    trips: () => [...trips.values()],
    community,
    me: () => ({
      publicProfile: profile.preferences.privacy.publicProfile,
      username: profile.username,
    }),
  });
  // Comunidad: reseñas, creadores, denuncias, moderación y avisos (y `GET /v1/perfil/:username`,
  // después de las rutas fijas de `/v1/perfil/yo`).
  const comunidad = registerComunidad({
    route,
    reply: json,
    fail: errorResponse,
    newId,
    now,
    trips: () => [...trips.values()],
    profile: () => profile,
    reviewer: options.revisor === true,
    community,
    lists: guardados,
  });
  // Lo que la revisión destaca o quita, para que la ficha pública lo diga.
  const featured = new Map<string, boolean>();
  registerPlanes({
    route,
    reply: json,
    fail: errorResponse,
    isSaved: guardados.isSaved,
    featuredOf: (planId) => featured.get(planId),
    community,
  });
  registerPublicar({
    route,
    reply: json,
    fail: errorResponse,
    newId,
    trips: () => [...trips.values()],
    reviewer: options.revisor === true,
    setFeatured: (planId, value) => featured.set(planId, value),
    setVerified: (planId, value) => {
      if (value) community.verified.add(planId);
      else community.verified.delete(planId);
    },
    isVerified: (planId) => community.verified.has(planId),
  });
  registerUsePlan({
    route,
    reply: json,
    fail: errorResponse,
    plans: fixturePlans(),
    trips,
    save,
    newId,
    now,
  });

  // Salir del viaje: desaparece de tu lista con su grupo. La maqueta no mira roles ni sucesor.
  route("POST /v1/viajes/:tripId/salir", ({ params }) =>
    tripOr404(params["tripId"], (trip) => {
      trips.delete(trip.id);
      groups.delete(trip.id);
      return json(204);
    }),
  );

  // Invitación recibida: la válida es el enlace de Kioto (aceptar lleva a Kioto); la caducada da
  // 410 y cualquier otro token, 404. La maqueta no marca la invitación como usada.
  const receivedOr = (token: string | undefined, then: (trip: Trip) => Response): Response => {
    if (token === INVITATION_TOKENS.caducada) return errorResponse(410, "INVITATION_EXPIRED");
    const trip = token === INVITATION_TOKENS.valida ? trips.get(TRIP_IDS.kioto) : undefined;
    return trip === undefined ? notFound() : then(trip);
  };
  route("GET /v1/invitaciones/:token", ({ params }) =>
    receivedOr(params["token"], (trip) =>
      json(200, {
        kind: "link",
        role: "traveler",
        trip: { name: trip.name, startDate: trip.startDate, endDate: trip.endDate },
        inviterFirstName: INVITER_FIRST_NAME,
        memberCount: groupOf(trip).members.filter((m) => m.role !== "guest").length,
      }),
    ),
  );
  // Las personas sin cuenta de Kioto se pueden ocupar; ocupar una la quita de la lista.
  route("GET /v1/invitaciones/:token/sin-cuenta", ({ params }) =>
    receivedOr(params["token"], (trip) =>
      json(200, {
        guests: groupOf(trip)
          .members.filter((m) => m.role === "guest")
          .map((m) => ({ id: m.participantId, displayName: m.name })),
      }),
    ),
  );
  route("POST /v1/invitaciones/:token/aceptar", ({ params, body }) =>
    receivedOr(params["token"], (trip) => {
      const group = groupOf(trip);
      const claimed = body["claimGuestId"];
      if (typeof claimed === "string") {
        if (!group.members.some((m) => m.participantId === claimed && m.role === "guest")) {
          return errorResponse(409, "GUEST_ALREADY_CLAIMED");
        }
        group.members = group.members.filter((m) => m.participantId !== claimed);
      }
      return json(200, { tripId: trip.id });
    }),
  );
  route("POST /v1/invitaciones/:token/rechazar", ({ params }) =>
    receivedOr(params["token"], () => json(204)),
  );

  // Avisos: una sola página (son pocos); marcarlos como leídos deja el contador a 0.
  route("GET /v1/notificaciones", () => json(200, { items: notifications, nextCursor: null }));
  route("GET /v1/notificaciones/sin-leer", () =>
    json(200, { count: notifications.filter((n) => !n.read).length }),
  );
  route("POST /v1/notificaciones/leidas", ({ query }) => {
    const upTo = query.get("upTo");
    const until = upTo === null ? Number.POSITIVE_INFINITY : Date.parse(upTo);
    notifications = notifications.map((n) =>
      Date.parse(n.createdAt) <= until ? { ...n, read: true } : n,
    );
    return json(204);
  });

  return async (request) => {
    const url = new URL(request.url);
    const segments = url.pathname.split("/");
    const text = await request.clone().text();
    let body: Record<string, unknown> = {};
    // Una subida de fichero (multipart) no es JSON: la maqueta lee sus campos de texto, no los
    // ficheros.
    const upload = (request.headers.get("content-type") ?? "").startsWith("multipart/");
    if (upload) {
      try {
        // Los tipos de React Native no traen `FormData.forEach`; la maqueta corre en web, que sí.
        const form = (await request.clone().formData()) as unknown as {
          forEach: (callback: (value: unknown, key: string) => void) => void;
        };
        form.forEach((value, key) => {
          if (typeof value === "string") body[key] = value;
        });
      } catch {
        return errorResponse(400, "INVALID_REQUEST");
      }
    } else if (text !== "") {
      try {
        body = JSON.parse(text) as Record<string, unknown>;
      } catch {
        return errorResponse(400, "INVALID_REQUEST");
      }
    }
    // Las rutas estáticas se registran antes que las de parámetro: gana la primera que encaja.
    for (const candidate of routes) {
      if (candidate.method !== request.method || candidate.segments.length !== segments.length) {
        continue;
      }
      const params: Params = {};
      const matches = candidate.segments.every((segment, index) => {
        const actual = segments[index] ?? "";
        if (segment.startsWith(":")) {
          params[segment.slice(1)] = decodeURIComponent(actual);
          return true;
        }
        return segment === actual;
      });
      if (matches) return candidate.handler({ params, body, query: url.searchParams });
    }
    return notFound();
  };
}
