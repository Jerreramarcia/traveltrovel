import { KIOTO_DAY1_STOP_IDS, TRIP_IDS } from "./fixtures";
import { MAQUETA_VIDEO_ID } from "./medios";
import { fixturePlans, MARTA_AUTHOR, NO_RATING } from "./planes";
import type { Trip } from "./types";

// «Mis planes» de la maqueta: un borrador sembrado desde el viaje de Kioto (con el itinerario del
// plan de partida de Kioto), en memoria. Sirve para el asistente de publicar; no mira roles ni
// comprueba lo que falta al enviar. Con `reviewer`, la revisión: la cola son los enviados.

type Handler = (context: {
  params: Record<string, string>;
  body: Record<string, unknown>;
  query: URLSearchParams;
}) => Response;

export type PublicarDeps = {
  route: (key: string, handler: Handler) => void;
  reply: (status: number, body?: unknown) => Response;
  fail: (status: number, code: string) => Response;
  newId: () => string;
  trips: () => Trip[];
  /** La cuenta es revisora (`?revisor=si`); sin ella, la revisión responde 404. */
  reviewer: boolean;
  setFeatured: (planId: string, featured: boolean) => void;
  /** Conceder o quitar «Plan probado» al aprobar (lo lee la comunidad: tarjetas y fichas). */
  setVerified: (planId: string, verified: boolean) => void;
  isVerified: (planId: string) => boolean;
};

export const MAQUETA_DRAFT_ID = "f6e00000-0000-4000-8000-000000000001";
export const MAQUETA_REJECTED_ID = "f6e00000-0000-4000-8000-000000000002";
export const MAQUETA_ALBUM_STOP_ID = "f6e00000-0003-4000-8000-000000000001";
const IN_REVIEW_ID = "f6e00000-0000-4000-8000-000000000003";
const HIDDEN_ID = "f6e00000-0000-4000-8000-000000000004";
const REMOVED_ID = "f6e00000-0000-4000-8000-000000000005";
const photoId = (n: number) => `f6e00000-0002-4000-8000-${String(n).padStart(12, "0")}`;

type Plan = ReturnType<typeof fixturePlans>[number];
type Itinerary = Plan["itinerary"];

const draftItinerary = (itinerary: Itinerary, newId: () => string) =>
  itinerary.map((day) => ({
    day: day.day,
    title: `Día ${String(day.day)}`,
    excursion: null,
    stops: day.stops.map((stop, index) => ({
      ...stop,
      id: newId(),
      // Cada tercera parada sin consejo, para ver «Falta tu consejo».
      tip: index % 3 === 2 ? null : stop.tip,
      sources: [] as string[],
    })),
  }));

type Draft = {
  planId: string;
  version: number;
  step: number;
  city: string;
  details: Record<string, unknown>;
  itinerary: ReturnType<typeof draftItinerary>;
  selection: unknown[];
  peopleConfirmed: boolean;
  badgeRequested?: boolean;
  summaryTouched?: boolean;
  categoriesTouched?: boolean;
  /** Cuándo se guardó (la app lo devuelve en `If-Match`; la maqueta no comprueba el 412). */
  updatedAt?: string;
};
type Record_ = {
  draft: Draft;
  tripId: string | null;
  status: "draft" | "in_review" | "published" | "rejected" | "hidden" | "removed";
  publishedVersion?: number;
  rejection?: unknown;
  /** Retirado por moderación: la norma y cuándo (`removed`). */
  removal?: { reason: string; at: string };
};

export function registerPublicar(deps: PublicarDeps) {
  const { route, reply, fail, newId, trips, reviewer, setFeatured, setVerified, isVerified } = deps;
  const base = fixturePlans()[1] as Plan;
  const createdAt = new Date().toISOString();
  /** El borrador con lo que la API siempre devuelve (la insignia sin pedir, la fecha de guardado). */
  const view = (draft: Draft) => ({
    badgeRequested: false,
    summaryTouched: false,
    categoriesTouched: false,
    ...draft,
    updatedAt: draft.updatedAt ?? createdAt,
  });
  const makeDraft = (planId: string, step: number, title: string): Draft => ({
    planId,
    version: 1,
    step,
    city: base.city,
    details: {
      title,
      summary: base.summary,
      categories: base.categories,
      forWhom: base.forWhom,
      pace: base.pace,
      bestTime: base.bestTime,
      budgetPerDayEur: null,
      tips: base.tips.slice(0, 3),
    },
    itinerary: draftItinerary(base.itinerary, newId),
    selection: [],
    peopleConfirmed: false,
  });
  // El borrador de Kioto: la tercera parada del día 1 es la de Gion del viaje, con su álbum ya
  // elegido (fotos 1, 2, 4 y 5 del viaje, una con permiso, y el vídeo).
  const kyoto = makeDraft(MAQUETA_DRAFT_ID, 2, "Kioto en 4 días");
  const gion = trips()
    .find((trip) => trip.id === TRIP_IDS.kioto)
    ?.days.flatMap((day) => day.stops)
    .find((stop) => stop.id === KIOTO_DAY1_STOP_IDS[1]);
  const third = kyoto.itinerary[0]?.stops[2];
  if (gion !== undefined && third !== undefined) {
    Object.assign(third, {
      id: MAQUETA_ALBUM_STOP_ID,
      name: gion.place.name,
      lat: gion.place.lat,
      lng: gion.place.lng,
    });
    const tripPhoto = (n: number) => `f3000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
    kyoto.selection = [
      tripPhoto(1),
      tripPhoto(2),
      tripPhoto(4),
      MAQUETA_VIDEO_ID,
      tripPhoto(5),
    ].map((mediaId, position) => ({
      stopId: MAQUETA_ALBUM_STOP_ID,
      source: { kind: "trip", mediaId },
      position,
      people: position === 2 ? "permission" : "none",
    }));
  }

  // El rechazado: tres paradas sin precio y dos fotos que no parecen suyas.
  const rejected = makeDraft(MAQUETA_REJECTED_ID, 4, "Granada en un finde");
  const unpriced = rejected.itinerary.flatMap((day) => day.stops).slice(0, 3);
  for (const stop of unpriced) Object.assign(stop, { priceLevel: null });

  // El publicado es un plan de partida, para que su ficha exista.
  const live = fixturePlans()[0] as Plan;
  const records = new Map<string, Record_>([
    [
      live.id,
      {
        draft: {
          ...makeDraft(live.id, 4, live.title),
          itinerary: draftItinerary(live.itinerary, newId),
        },
        tripId: null,
        status: "published",
        publishedVersion: 1,
      },
    ],
    [
      IN_REVIEW_ID,
      {
        // Pide «Plan probado»: la revisión enseña sus pruebas y exige decidirla.
        draft: { ...makeDraft(IN_REVIEW_ID, 4, "Lisboa en 4 días"), badgeRequested: true },
        tripId: null,
        status: "in_review",
      },
    ],
    [
      MAQUETA_REJECTED_ID,
      {
        draft: rejected,
        tripId: null,
        status: "rejected",
        rejection: {
          reasons: [
            { reason: "missing_prices", stopIds: unpriced.map((stop) => stop.id) },
            { reason: "photos_not_own", mediaIds: [photoId(3), photoId(7)] },
          ],
          note: "Buen plan. Faltan precios y dos fotos no parecen tuyas.",
          at: new Date().toISOString(),
        },
      },
    ],
    [
      MAQUETA_DRAFT_ID,
      {
        draft: kyoto,
        tripId: TRIP_IDS.kioto,
        status: "draft",
      },
    ],
    [
      HIDDEN_ID,
      {
        draft: makeDraft(HIDDEN_ID, 4, "Roma clásica"),
        tripId: null,
        status: "hidden",
        publishedVersion: 1,
      },
    ],
    [
      REMOVED_ID,
      {
        // Retirado desde la bandeja: «Retirado», el motivo y las normas; vuelve con una versión nueva.
        draft: makeDraft(REMOVED_ID, 4, "Oporto con calma"),
        tripId: null,
        status: "removed",
        publishedVersion: 1,
        removal: { reason: "photos", at: "2026-11-04T09:30:00.000Z" },
      },
    ],
  ]);

  const myPlan = ({ draft, tripId, status, publishedVersion, rejection, removal }: Record_) => ({
    id: draft.planId,
    title: String(draft.details["title"]),
    city: base.city,
    country: base.country,
    days: draft.itinerary.length,
    stops: draft.itinerary.reduce((sum, day) => sum + day.stops.length, 0),
    categories: draft.details["categories"],
    author: MARTA_AUTHOR,
    uses: 0,
    cover: null,
    featured: false,
    verified: false,
    rating: NO_RATING,
    status,
    draftStep:
      status === "draft" || status === "rejected" || draft.version > (publishedVersion ?? Infinity)
        ? draft.step
        : null,
    rejection: rejection ?? null,
    publishedVersion: publishedVersion ?? null,
    hasDraftVersion: publishedVersion !== undefined && draft.version > publishedVersion,
    sourceTripId: tripId,
    hiddenAt: status === "hidden" ? "2026-11-03T12:00:00.000Z" : null,
    removal: status === "removed" ? (removal ?? null) : null,
  });

  // Un plan de partida con la forma de `MyPlan`.
  const starterPlan = (plan: Plan, featured: boolean) => ({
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
    featured,
    verified: plan.verified,
    rating: plan.rating,
    status: "published",
    draftStep: null,
    rejection: null,
    publishedVersion: plan.version,
    hasDraftVersion: false,
    sourceTripId: null,
    hiddenAt: null,
    removal: null,
  });

  const withPlan = (planId: string | undefined, then: (found: Record_) => Response) => {
    const found = records.get(planId ?? "");
    return found === undefined ? fail(404, "NOT_FOUND") : then(found);
  };

  // Como la API: solo se oculta uno publicado y solo se muestra uno oculto (un retirado, nunca).
  const setStatus = (
    planId: string | undefined,
    from: Record_["status"],
    status: Record_["status"],
  ) =>
    withPlan(planId, (found) => {
      if (found.status !== from) return fail(409, "ID_CONFLICT");
      found.status = status;
      return reply(200, myPlan(found));
    });
  route("POST /v1/mis-planes/:planId/ocultar", ({ params }) =>
    setStatus(params["planId"], "published", "hidden"),
  );
  route("POST /v1/mis-planes/:planId/mostrar", ({ params }) =>
    setStatus(params["planId"], "hidden", "published"),
  );
  route("POST /v1/mis-planes/:planId/nueva-version", ({ params }) =>
    withPlan(params["planId"], (found) => {
      found.draft = { ...found.draft, version: (found.publishedVersion ?? 1) + 1, step: 2 };
      return reply(201, view(found.draft));
    }),
  );
  route("DELETE /v1/mis-planes/:planId", ({ params }) =>
    withPlan(params["planId"], () => {
      records.delete(params["planId"] ?? "");
      return reply(204);
    }),
  );
  route("GET /v1/mis-planes", () => reply(200, { plans: [...records.values()].map(myPlan) }));
  route("POST /v1/mis-planes", ({ body }) => {
    const tripId = String(body["tripId"]);
    const trip = trips().find((one) => one.id === tripId);
    if (trip === undefined) return fail(404, "NOT_FOUND");
    if ([...records.values()].some((one) => one.tripId === tripId)) {
      return fail(409, "PLAN_ALREADY_EXISTS");
    }
    const draft = makeDraft(newId(), 1, trip.name);
    records.set(draft.planId, { draft, tripId, status: "draft" });
    return reply(201, view(draft));
  });
  route("GET /v1/mis-planes/:planId/borrador", ({ params }) =>
    withPlan(params["planId"], ({ draft }) => reply(200, view(draft))),
  );
  route("PUT /v1/mis-planes/:planId/borrador", ({ params, body }) =>
    withPlan(params["planId"], (found) => {
      found.draft = {
        ...found.draft,
        ...(body as Partial<Draft>),
        updatedAt: new Date().toISOString(),
      };
      return reply(200, view(found.draft));
    }),
  );
  // La foto difuminada: en web no se llega a crear, solo se responde.
  route("POST /v1/mis-planes/:planId/borrador/fotos", ({ params }) =>
    withPlan(params["planId"], () => reply(201, { mediaId: newId() })),
  );
  route("POST /v1/mis-planes/:planId/borrador/recargar", ({ params }) =>
    withPlan(params["planId"], ({ draft }) => reply(200, view(draft))),
  );
  route("GET /v1/mis-planes/:planId/borrador/presupuesto", ({ params }) =>
    withPlan(params["planId"], () => reply(200, { perPersonPerDayEur: 62 })),
  );
  route("POST /v1/mis-planes/:planId/enviar", ({ params }) =>
    withPlan(params["planId"], (found) => {
      // Un retirado con versión publicada sigue «Retirado» (como la API, que deja el estado de un
      // plan publicado): la app enseña «retirado + Revisar». La maqueta no sigue el estado de cada
      // versión, así que los demás pasan a la cola de revisión.
      if (found.status !== "removed" || found.publishedVersion === undefined) {
        found.status = "in_review";
      }
      return reply(200, myPlan(found));
    }),
  );

  registerRevision();

  function registerRevision() {
    const asReviewer = (handler: Handler): Handler => {
      return (context) => (reviewer ? handler(context) : fail(404, "NOT_FOUND"));
    };
    // La ficha de un enviado: su borrador, con dos fotos en la primera parada (una con permiso y
    // otra difuminada) y una en la segunda. Sin imágenes: la app pinta el degradado.
    const reviewPlan = (found: Record_) => {
      const { draft } = found;
      const [first, second] = draft.itinerary.flatMap((day) => day.stops);
      const media = [
        { stop: first, people: "permission", position: 0 },
        { stop: first, people: "blurred", position: 1 },
        { stop: second, people: "none", position: 0 },
      ].map(({ stop, people, position }, index) => ({
        id: photoId(index + 1),
        kind: "photo",
        stopId: stop?.id ?? null,
        width: 1600,
        height: 1200,
        durationSeconds: null,
        position,
        people,
      }));
      const { title, summary, categories, forWhom, pace, bestTime, budgetPerDayEur, tips } =
        draft.details;
      return {
        id: draft.planId,
        title,
        city: base.city,
        country: base.country,
        days: draft.itinerary.length,
        stops: draft.itinerary.reduce((sum, day) => sum + day.stops.length, 0),
        categories,
        author: MARTA_AUTHOR,
        uses: 0,
        cover: null,
        featured: false,
        verified: false,
        rating: NO_RATING,
        version: draft.version,
        summary,
        forWhom,
        pace,
        bestTime,
        budgetPerDayEur,
        tips,
        checkedOn: base.checkedOn,
        timeZone: base.timeZone,
        itinerary: draft.itinerary.map((day) => ({
          ...day,
          stops: day.stops.map((stop) => ({ ...stop, sources: undefined })),
        })),
        media,
        hiddenByAuthor: false,
        saved: false,
        selection: [],
        badge: {
          requested: draft.badgeRequested === true,
          current: isVerified(draft.planId),
          evidence: draft.badgeRequested === true ? evidenceOf(draft) : null,
        },
      };
    };
    // Pruebas de ejemplo: cada tercera parada sin fotos del viaje y cada cuarta colocada a mano; el
    // último día va justo de tiempo (más de 16 h).
    const evidenceOf = (draft: Draft) => {
      const stops = draft.itinerary
        .flatMap((day) => day.stops)
        .map((stop, index) => {
          const tripPhotos = index % 3 === 2 ? 0 : 2 + (index % 2);
          return {
            stopId: stop.id,
            name: stop.name,
            tripPhotos,
            datedInTrip: tripPhotos === 0 ? 0 : tripPhotos - (index % 2),
            placedByGps: tripPhotos === 0 || index % 4 === 3 ? 0 : 1,
          };
        });
      return {
        stops,
        days: draft.itinerary.map((day, index, all) => ({
          dayNumber: day.day,
          plannedMinutes: index === all.length - 1 ? 1020 : 480 + 60 * day.stops.length,
          availableMinutes: 960,
        })),
        summary: {
          stopsWithEvidence: stops.filter((stop) => stop.datedInTrip >= 1 && stop.placedByGps >= 1)
            .length,
          totalStops: stops.length,
        },
      };
    };
    const waiting = (planId: string | undefined, then: (found: Record_) => Response) =>
      withPlan(planId, (found) =>
        found.status === "in_review" ? then(found) : fail(409, "ID_CONFLICT"),
      );

    route(
      "GET /v1/revision/planes",
      asReviewer(() =>
        reply(200, {
          plans: [...records.values()].filter((one) => one.status === "in_review").map(myPlan),
        }),
      ),
    );
    route(
      "GET /v1/revision/planes/:planId",
      asReviewer(({ params }) =>
        withPlan(params["planId"], (found) =>
          found.status === "in_review" ? reply(200, reviewPlan(found)) : fail(404, "NOT_FOUND"),
        ),
      ),
    );
    // Como la API: con la insignia pedida, `badge` es obligatorio y negarla pide un motivo. Sin
    // pedirla, la que ya tiene se conserva salvo con `grant: false`, que la quita; y sin tenerla
    // no se puede conceder.
    route(
      "POST /v1/revision/planes/:planId/aprobar",
      asReviewer(({ params, body }) =>
        waiting(params["planId"], (found) => {
          const badge = body["badge"] as { grant?: unknown; reason?: unknown } | undefined;
          if (found.draft.badgeRequested === true) {
            if (badge === undefined || typeof badge.grant !== "boolean") {
              return fail(400, "INVALID_REQUEST");
            }
            const reason = typeof badge.reason === "string" ? badge.reason.trim() : "";
            if (!badge.grant && reason === "") return fail(400, "INVALID_REQUEST");
            setVerified(found.draft.planId, badge.grant);
          } else if (badge?.grant === true) {
            if (!isVerified(found.draft.planId)) return fail(400, "INVALID_REQUEST");
          } else if (badge?.grant === false) {
            setVerified(found.draft.planId, false);
          }
          return setStatus(params["planId"], "in_review", "published");
        }),
      ),
    );
    route(
      "POST /v1/revision/planes/:planId/rechazar",
      asReviewer(({ params, body }) =>
        waiting(params["planId"], (found) => {
          found.rejection = { ...body, at: new Date().toISOString() };
          return setStatus(params["planId"], "in_review", "rejected");
        }),
      ),
    );
    // Vale para los de «Mis planes» y para los de partida, cuya ficha lo refleja.
    route(
      "POST /v1/revision/planes/:planId/destacar",
      asReviewer(({ params, body }) => {
        const planId = params["planId"] ?? "";
        const featured = body["featured"] === true;
        const record = records.get(planId);
        const starter = fixturePlans().find((plan) => plan.id === planId);
        if (record === undefined && starter === undefined) return fail(404, "NOT_FOUND");
        setFeatured(planId, featured);
        if (record !== undefined) return reply(200, { ...myPlan(record), featured });
        return reply(200, starterPlan(starter as Plan, featured));
      }),
    );
  }
}
