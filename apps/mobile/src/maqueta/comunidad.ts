import { USER_ID } from "./fixtures";
import {
  fixturePlans,
  LUCIA_AUTHOR,
  LUCIA_ID,
  LUCIA_USERNAME,
  MARTA_AUTHOR,
  type PlanCommunity,
  summarizePlan,
} from "./planes";
import type { Profile, Trip } from "./types";

export { LUCIA_ID, LUCIA_USERNAME } from "./planes";
export { LUCIA_LIST_ID } from "./guardados";

// Comunidad de la maqueta (fase 6b), en memoria: reseñas, nota e insignia, creadores ocultos, la
// página del creador, denuncias, la bandeja de moderación y los avisos de cambio. Responde con la
// forma y los códigos de error de `@app/contracts`, pero no es la API: la persona de la maqueta
// (Marta) es la única que escribe y no hay más sesiones. Datos: 3 reseñas del plan de Lisboa (de
// Marta, que no puede reseñarlo), Marta sin «Perfil público» y Lucía con él, y una bandeja con 2
// cosas denunciadas. El plan de Kioto se puede reseñar con el viaje de Kioto, que ya empezó.

type Handler = (context: {
  params: Record<string, string>;
  body: Record<string, unknown>;
  query: URLSearchParams;
}) => Response;

type Plan = ReturnType<typeof fixturePlans>[number];
type Rating = { average: number | null; count: number };
type ProfileLink = { username: string | null; profileId: string };
type Person = { profileId: string; name: string; profileLink: ProfileLink };
type ReviewMedia = { id: string; width: number; height: number };
type ReviewRecord = {
  id: string;
  planId: string;
  author: Person;
  stars: number;
  tags: string[];
  text: string | null;
  media: ReviewMedia[];
  tripMonth: string;
  edited: boolean;
  status: "visible" | "hidden";
  createdAt: string;
};
type QueueItem = {
  targetType: "plan" | "plan_media" | "review" | "list";
  targetId: string;
  planId: string | null;
  preview: string;
  reasons: Map<string, number>;
  texts: string[];
  firstAt: string;
};

const DAY_MS = 86_400_000;
const reviewUuid = (n: number) => `f7100000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const personUuid = (n: number) => `a3000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const LISBOA_PLAN = "f6a00000-0000-4000-8000-000000000001";
const LISBOA_PHOTO = (n: number) => `f6c00000-0001-4000-8000-${String(n).padStart(12, "0")}`;

/** Las reseñas de Lisboa, de la más reciente a la más antigua. */
export const MAQUETA_REVIEW_IDS = [reviewUuid(1), reviewUuid(2), reviewUuid(3)] as const;
/** La bandeja de moderación de partida: una foto de Lisboa (3 denuncias) y una reseña (1). */
export const MAQUETA_QUEUE_KEYS = [
  `plan_media:${LISBOA_PHOTO(4)}`,
  `review:${reviewUuid(3)}`,
] as const;

const LUCIA: Person = { profileId: LUCIA_ID, ...LUCIA_AUTHOR };
const DAVID: Person = {
  profileId: personUuid(2),
  name: "David R.",
  profileLink: { username: null, profileId: personUuid(2) },
};
const CARMEN: Person = {
  profileId: personUuid(3),
  name: "Carmen V.",
  profileLink: { username: null, profileId: personUuid(3) },
};
const MARTA: Person = { profileId: USER_ID, ...MARTA_AUTHOR };
const PEOPLE = [MARTA, LUCIA, DAVID, CARMEN];

// Los valores de `@app/contracts` (la app no importa su raíz): etiquetas, motivos, normas…
const REVIEW_TAGS = [
  "exact_times",
  "current_prices",
  "easy_to_follow",
  "well_chosen",
  "unrealistic",
];
const REPORT_REASONS: Record<QueueItem["targetType"], string[]> = {
  plan: ["false_info", "not_own_photos", "offensive", "spam", "other"],
  plan_media: ["unwanted_person", "not_own_photo", "offensive", "other"],
  review: ["not_traveled", "offensive", "spam", "other"],
  list: ["offensive", "spam", "other"],
};
const COMMUNITY_RULES = ["own", "photos", "prices", "personal", "affiliate"];
const STOP_NOTICE_KINDS = ["closed", "hours", "price", "other"];
const TARGET_KEY = /^(plan|plan_media|review|list):[0-9a-f-]{36}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** El estado de comunidad que leen también los planes y los guardados (su nota y si se ven). */
export function createCommunity(now: Date) {
  const ago = (days: number) => new Date(now.getTime() - days * DAY_MS).toISOString();
  const reviews = new Map<string, ReviewRecord>(
    [
      {
        id: reviewUuid(1),
        planId: LISBOA_PLAN,
        author: LUCIA,
        stars: 5,
        tags: ["exact_times", "current_prices"],
        text: "Los horarios están clavados y los precios eran los reales. Sintra a primera hora, sin colas.",
        media: [
          { id: "f7200000-0000-4000-8000-000000000001", width: 1600, height: 1200 },
          { id: "f7200000-0000-4000-8000-000000000002", width: 1200, height: 1600 },
        ],
        tripMonth: ago(10).slice(0, 7),
        edited: false,
        status: "visible" as const,
        createdAt: ago(3),
      },
      {
        id: reviewUuid(2),
        planId: LISBOA_PLAN,
        author: DAVID,
        stars: 4,
        tags: ["easy_to_follow"],
        text: "Fácil de seguir. El segundo día es largo: nosotros saltamos un miradouro.",
        media: [],
        tripMonth: ago(40).slice(0, 7),
        edited: true,
        status: "visible" as const,
        createdAt: ago(20),
      },
      {
        id: reviewUuid(3),
        planId: LISBOA_PLAN,
        author: CARMEN,
        stars: 5,
        tags: ["well_chosen"],
        text: null,
        media: [],
        tripMonth: ago(70).slice(0, 7),
        edited: false,
        status: "visible" as const,
        createdAt: ago(40),
      },
    ].map((review) => [review.id, review]),
  );
  const verified = new Set([LISBOA_PLAN]);
  const removedPlans = new Set<string>();
  const hidden = new Set<string>();

  const ratingOf = (planId: string): Rating => {
    const stars = [...reviews.values()]
      .filter((review) => review.planId === planId && review.status === "visible")
      .map((review) => review.stars);
    return stars.length === 0
      ? { average: null, count: 0 }
      : { average: stars.reduce((sum, n) => sum + n, 0) / stars.length, count: stars.length };
  };
  const community: PlanCommunity = {
    decorate: (plan) => ({ ...plan, rating: ratingOf(plan.id), verified: verified.has(plan.id) }),
    listed: (plan) =>
      !removedPlans.has(plan.id) &&
      (plan.author.profileLink === null || !hidden.has(plan.author.profileLink.profileId)),
  };
  return { ...community, reviews, verified, removedPlans, hidden, ratingOf };
}

export type Community = ReturnType<typeof createCommunity>;

export type ComunidadDeps = {
  route: (key: string, handler: Handler) => void;
  reply: (status: number, body?: unknown) => Response;
  fail: (status: number, code: string, details?: Record<string, unknown>) => Response;
  newId: () => string;
  now: Date;
  trips: () => Trip[];
  profile: () => Profile;
  /** La cuenta es revisora (`?revisor=si`); sin ella, la bandeja responde 404. */
  reviewer: boolean;
  community: Community;
  lists: {
    publicListsOf: (ownerId: string) => unknown[];
    publicListName: (listId: string) => string | null;
    hideList: (listId: string) => void;
  };
};

export function registerComunidad(deps: ComunidadDeps) {
  const { route, reply, fail, newId, now, trips, profile, reviewer, community, lists } = deps;
  const { reviews, verified, removedPlans, hidden, ratingOf } = community;
  const plans = fixturePlans();
  const planOf = (id: string | undefined) => plans.find((plan) => plan.id === id);
  /** Un plan que se ve públicamente (no retirado). */
  const publicPlan = (id: string | undefined) => {
    const plan = planOf(id);
    return plan === undefined || removedPlans.has(plan.id) ? undefined : plan;
  };
  const authorId = (plan: Plan) => plan.author.profileLink?.profileId ?? null;

  // --- Reseñas -----------------------------------------------------------------------------------
  /** Los viajes míos con el plan que ya han empezado; y si hay alguno que aún no. */
  const tripsWith = (planId: string) => {
    const used = trips().filter((trip) => trip.plan?.planId === planId);
    return {
      started: used.filter((trip) => trip.status !== "upcoming"),
      any: used.length > 0,
    };
  };
  const myReview = (planId: string) =>
    [...reviews.values()].find(
      (review) => review.planId === planId && review.author.profileId === USER_ID,
    );
  const permissionOf = (plan: Plan) => {
    const denied = (reason: string, myReviewId: string | null = null) => ({
      allowed: false,
      reason,
      trip: null,
      trips: [],
      myReviewId,
    });
    if (authorId(plan) === USER_ID) return denied("author");
    const mine = myReview(plan.id);
    if (mine !== undefined) return denied("already", mine.status === "visible" ? mine.id : null);
    const { started, any } = tripsWith(plan.id);
    // Todos los que valen, del que empezó antes al último, como la API; el primero es `trip`.
    const usable = [...started].sort((a, b) => a.startDate.localeCompare(b.startDate));
    const first = usable[0];
    if (first === undefined) return denied(any ? "not_started" : "not_traveled");
    const view = (trip: typeof first) => ({
      tripId: trip.id,
      startDate: trip.startDate,
      endDate: trip.endDate,
    });
    return {
      allowed: true,
      reason: null,
      trip: view(first),
      trips: usable.map(view),
      myReviewId: null,
    };
  };
  const histogramOf = (planId: string) => {
    const histogram = { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 };
    for (const review of reviews.values()) {
      if (review.planId === planId && review.status === "visible") {
        histogram[String(review.stars) as keyof typeof histogram] += 1;
      }
    }
    return histogram;
  };
  const view = (review: ReviewRecord) => ({
    id: review.id,
    planId: review.planId,
    author: { name: review.author.name, profileLink: review.author.profileLink },
    stars: review.stars,
    tags: review.tags,
    text: review.text,
    media: review.media,
    tripMonth: review.tripMonth,
    edited: review.edited,
    mine: review.author.profileId === USER_ID,
    createdAt: review.createdAt,
  });

  // Fotos subidas para una reseña y aún sin usar (`kind: "upload"`).
  const uploads = new Map<string, ReviewMedia>();

  /** Lo que se escribe en una reseña, validado como el contrato; o el error que toca. */
  const contentOf = (
    body: Record<string, unknown>,
    current: ReviewMedia[] = [],
  ):
    | { error: Response }
    | { stars: number; tags: string[]; text: string | null; media: ReviewMedia[] } => {
    const invalid = { error: fail(400, "INVALID_REQUEST") };
    const { stars, tags, text, media } = body;
    if (typeof stars !== "number" || !Number.isInteger(stars) || stars < 1 || stars > 5) {
      return invalid;
    }
    if (!Array.isArray(tags) || tags.some((tag) => !REVIEW_TAGS.includes(String(tag)))) {
      return invalid;
    }
    if (text !== null && typeof text !== "string") return invalid;
    const trimmed = typeof text === "string" ? text.trim() : "";
    if (trimmed.length > 1000) return invalid;
    if (!Array.isArray(media) || media.length > 6) return invalid;
    const chosen: ReviewMedia[] = [];
    const missing: string[] = [];
    for (const raw of media as Record<string, unknown>[]) {
      if (raw["kind"] === "trip" && typeof raw["photoId"] === "string") {
        chosen.push({ id: newId(), width: 1600, height: 1200 });
      } else if (raw["kind"] === "upload" && typeof raw["mediaId"] === "string") {
        const id = raw["mediaId"];
        const found = current.find((one) => one.id === id) ?? uploads.get(id);
        if (found === undefined) missing.push(id);
        else chosen.push(found);
      } else return invalid;
    }
    if (missing.length > 0) {
      return { error: fail(409, "REVIEW_MEDIA_MISSING", { mediaIds: missing }) };
    }
    for (const one of chosen) uploads.delete(one.id);
    return {
      stars,
      tags: [...new Set(tags.map(String))],
      text: trimmed === "" ? null : trimmed,
      media: chosen,
    };
  };

  route("GET /v1/planes/:planId/resenas", ({ params, query }) => {
    const plan = publicPlan(params["planId"]);
    if (plan === undefined) return fail(404, "NOT_FOUND");
    const filter = query.get("filter") ?? "all";
    if (filter !== "all" && filter !== "photos") return fail(400, "INVALID_REQUEST");
    const limit = Math.min(Number(query.get("limit") ?? 20) || 20, 50);
    const offset = Number(query.get("cursor") ?? 0) || 0;
    const found = [...reviews.values()]
      .filter(
        (review) =>
          review.planId === plan.id &&
          review.status === "visible" &&
          !hidden.has(review.author.profileId) &&
          (filter === "all" || review.media.length > 0),
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const next = offset + limit;
    return reply(200, {
      summary: { ...ratingOf(plan.id), histogram: histogramOf(plan.id) },
      permission: permissionOf(plan),
      reviews: found.slice(offset, next).map(view),
      nextCursor: next < found.length ? String(next) : null,
    });
  });
  route("POST /v1/planes/:planId/resenas/fotos", ({ params, body }) => {
    const plan = publicPlan(params["planId"]);
    if (plan === undefined) return fail(404, "NOT_FOUND");
    const permission = permissionOf(plan);
    if (!permission.allowed && permission.myReviewId === null) {
      return fail(403, "REVIEW_NOT_ALLOWED");
    }
    const id = typeof body["id"] === "string" ? body["id"] : "";
    const width = Number(body["width"]);
    const height = Number(body["height"]);
    if (!UUID.test(id) || !(width >= 1) || !(height >= 1)) return fail(400, "INVALID_REQUEST");
    if (!["none", "blurred", "permission"].includes(String(body["people"]))) {
      return fail(400, "INVALID_REQUEST");
    }
    // La foto del álbum de la que sale la difuminada: la maqueta no comprueba de qué viaje es.
    const blurredFrom = body["blurredFrom"];
    if (blurredFrom !== undefined && (typeof blurredFrom !== "string" || !UUID.test(blurredFrom))) {
      return fail(400, "INVALID_REQUEST");
    }
    uploads.set(id, { id, width, height });
    return reply(201, { mediaId: id });
  });
  route("POST /v1/planes/:planId/resenas", ({ params, body }) => {
    const plan = publicPlan(params["planId"]);
    if (plan === undefined) return fail(404, "NOT_FOUND");
    const permission = permissionOf(plan);
    if (permission.reason === "already") return fail(409, "ALREADY_REVIEWED");
    if (!permission.allowed) return fail(403, "REVIEW_NOT_ALLOWED");
    const trip = tripsWith(plan.id).started.find((one) => one.id === body["tripId"]);
    if (trip === undefined) return fail(403, "REVIEW_NOT_ALLOWED");
    const content = contentOf(body);
    if ("error" in content) return content.error;
    const review: ReviewRecord = {
      id: newId(),
      planId: plan.id,
      author: MARTA,
      ...content,
      tripMonth: trip.startDate.slice(0, 7),
      edited: false,
      status: "visible",
      createdAt: now.toISOString(),
    };
    reviews.set(review.id, review);
    return reply(201, view(review));
  });
  /** Mi reseña visible (la ajena o la oculta por moderación: 404). */
  const mineOr404 = (id: string | undefined, then: (review: ReviewRecord) => Response) => {
    const review = reviews.get(id ?? "");
    return review === undefined ||
      review.author.profileId !== USER_ID ||
      review.status !== "visible"
      ? fail(404, "NOT_FOUND")
      : then(review);
  };
  route("PATCH /v1/resenas/:reviewId", ({ params, body }) =>
    mineOr404(params["reviewId"], (review) => {
      const content = contentOf(body, review.media);
      if ("error" in content) return content.error;
      const edited = { ...review, ...content, edited: true };
      reviews.set(review.id, edited);
      return reply(200, view(edited));
    }),
  );
  // Como la API: la visible se borra entera; la oculta por moderación se vacía (texto, etiquetas y
  // fotos) y se queda, así que borrar y volver a escribir no deshace la moderación.
  route("DELETE /v1/resenas/:reviewId", ({ params }) => {
    const review = reviews.get(params["reviewId"] ?? "");
    if (review?.author.profileId !== USER_ID) return fail(404, "NOT_FOUND");
    if (review.status === "visible") reviews.delete(review.id);
    else reviews.set(review.id, { ...review, tags: [], text: null, media: [] });
    return reply(204);
  });

  // --- Creadores ocultos y página del creador ----------------------------------------------------
  const personOf = (id: string | undefined) => PEOPLE.find((person) => person.profileId === id);
  // Desde cuándo oculto a cada creador, para «Descargar mis datos» (como la API).
  const hiddenSince = new Map<string, string>();
  route("GET /v1/creadores-ocultos", () =>
    reply(200, {
      creators: [...hidden].flatMap((id) => {
        const person = personOf(id);
        return person === undefined ? [] : [{ profileId: id, name: person.name }];
      }),
    }),
  );
  route("PUT /v1/creadores-ocultos/:profileId", ({ params }) => {
    // Ocultarse a una misma es un 400; a alguien que no existe, un 404 (como la API).
    if (params["profileId"] === USER_ID) return fail(400, "INVALID_REQUEST");
    const person = personOf(params["profileId"]);
    if (person === undefined) return fail(404, "NOT_FOUND");
    hidden.add(person.profileId);
    if (!hiddenSince.has(person.profileId)) hiddenSince.set(person.profileId, now.toISOString());
    return reply(204);
  });
  route("DELETE /v1/creadores-ocultos/:profileId", ({ params }) => {
    hidden.delete(params["profileId"] ?? "");
    hiddenSince.delete(params["profileId"] ?? "");
    return reply(204);
  });

  /** La página de una persona con planes publicados (Marta, Lucía), o `null` si no la tiene. */
  const creatorPage = (person: Person) => {
    const own = plans.filter(
      (plan) => authorId(plan) === person.profileId && !removedPlans.has(plan.id),
    );
    const me = profile();
    const isMarta = person.profileId === USER_ID;
    // Cada persona con su ajuste: Lucía lo tiene encendido; Marta, según su perfil; David y
    // Carmen, apagado. Sin planes visibles ni perfil público no hay página (404, como la API).
    const isPublic =
      person.profileId === LUCIA_ID || (isMarta && me.preferences.privacy.publicProfile);
    if (own.length === 0 && !isPublic) return null;
    const about = isMarta
      ? { username: me.username, city: me.city, bio: me.bio }
      : {
          username: LUCIA_USERNAME,
          city: "Valencia",
          bio: "Cafés, mercados y miradores. Viajo despacio.",
        };
    const ratings = own.map((plan) => ratingOf(plan.id)).filter((rating) => rating.count > 0);
    const count = ratings.reduce((sum, rating) => sum + rating.count, 0);
    const total = ratings.reduce((sum, rating) => sum + (rating.average ?? 0) * rating.count, 0);
    const badges = own.filter((plan) => verified.has(plan.id)).length;
    return {
      profileId: person.profileId,
      name: person.name,
      initial: person.name.slice(0, 1).toUpperCase(),
      username: isPublic ? about.username : null,
      city: isPublic ? about.city : null,
      bio: isPublic ? about.bio : null,
      counters: { plans: own.length, travelers: own.reduce((sum, plan) => sum + plan.uses, 0) },
      rating: { average: count === 0 ? null : total / count, count },
      verifiedTrips: badges === 0 ? null : badges,
      places: {
        countries: new Set(own.map((plan) => plan.country)).size,
        cities: new Set(own.map((plan) => `${plan.city}|${plan.country}`)).size,
      },
      plans: own.map((plan) => summarizePlan(community.decorate(plan))),
      lists: isPublic ? lists.publicListsOf(person.profileId) : [],
      hiddenByMe: hidden.has(person.profileId),
    };
  };
  const pageOr404 = (person: Person | undefined) => {
    const page = person === undefined ? null : creatorPage(person);
    return page === null ? fail(404, "NOT_FOUND") : reply(200, page);
  };
  route("GET /v1/creadores/:profileId", ({ params }) => pageOr404(personOf(params["profileId"])));
  // Por `@usuario`, solo con «Perfil público» encendido.
  route("GET /v1/perfil/:username", ({ params }) => {
    const username = params["username"];
    if (username === LUCIA_USERNAME) return pageOr404(LUCIA);
    const me = profile();
    return username === me.username && me.preferences.privacy.publicProfile
      ? pageOr404(MARTA)
      : fail(404, "NOT_FOUND");
  });

  // --- Denuncias y moderación --------------------------------------------------------------------
  type Report = {
    id: string;
    targetType: QueueItem["targetType"];
    targetId: string;
    planId: string | null;
    reason: string;
    text: string | null;
    createdAt: string;
  };
  const myReports = new Map<string, Report>();
  const queue = new Map<string, QueueItem>();
  const seed = (key: string, item: Omit<QueueItem, "reasons"> & { reasons: [string, number][] }) =>
    queue.set(key, { ...item, reasons: new Map(item.reasons) });
  const lisboa = planOf(LISBOA_PLAN);
  seed(MAQUETA_QUEUE_KEYS[0], {
    targetType: "plan_media",
    targetId: LISBOA_PHOTO(4),
    planId: LISBOA_PLAN,
    preview: `Foto de ${lisboa?.title ?? ""}`,
    reasons: [
      ["unwanted_person", 2],
      ["not_own_photo", 1],
    ],
    texts: ["Salgo yo en la foto y no lo autoricé."],
    firstAt: new Date(now.getTime() - 2 * DAY_MS).toISOString(),
  });
  seed(MAQUETA_QUEUE_KEYS[1], {
    targetType: "review",
    targetId: reviewUuid(3),
    planId: LISBOA_PLAN,
    preview: "Reseña de Carmen V. (5 estrellas, sin texto)",
    reasons: [["spam", 1]],
    texts: [],
    firstAt: new Date(now.getTime() - DAY_MS).toISOString(),
  });

  /** Lo denunciado, si existe y se ve: su plan y un texto corto; o `null`. */
  const describe = (
    targetType: QueueItem["targetType"],
    targetId: string,
    planId: unknown,
  ): { planId: string | null; preview: string } | null => {
    if (targetType === "plan") {
      const plan = publicPlan(targetId);
      return plan === undefined ? null : { planId: plan.id, preview: plan.title };
    }
    if (targetType === "plan_media") {
      const plan = publicPlan(typeof planId === "string" ? planId : undefined);
      if (plan === undefined || !plan.media.some((media) => media.id === targetId)) return null;
      return { planId: plan.id, preview: `Foto de ${plan.title}` };
    }
    if (targetType === "review") {
      const review = reviews.get(targetId);
      if (review === undefined || review.status !== "visible") return null;
      return {
        planId: review.planId,
        preview: (review.text ?? `Reseña de ${review.author.name}`).slice(0, 80),
      };
    }
    const name = lists.publicListName(targetId);
    return name === null ? null : { planId: null, preview: name };
  };

  route("POST /v1/denuncias", ({ body }) => {
    const targetType = body["targetType"] as QueueItem["targetType"];
    const targetId = typeof body["targetId"] === "string" ? body["targetId"] : "";
    const reasons = REPORT_REASONS[targetType] as string[] | undefined;
    const text = typeof body["text"] === "string" ? body["text"].trim() : null;
    if (
      reasons === undefined ||
      !UUID.test(targetId) ||
      !reasons.includes(String(body["reason"])) ||
      (targetType === "plan_media" && typeof body["planId"] !== "string") ||
      (text !== null && text.length > 500)
    ) {
      return fail(400, "INVALID_REQUEST");
    }
    const key = `${targetType}:${targetId}`;
    // Repetirla devuelve la misma mientras siga abierta.
    const existing = myReports.get(key);
    if (existing !== undefined && queue.has(key)) return reply(200, existing);
    const target = describe(targetType, targetId, body["planId"]);
    if (target === null) return fail(404, "NOT_FOUND");
    const report: Report = {
      id: newId(),
      targetType,
      targetId,
      // Como `resolveTarget` de la API: la reseña lleva su plan, el plan el suyo, la lista ninguno.
      planId: target.planId,
      reason: String(body["reason"]),
      text: text === "" ? null : text,
      createdAt: now.toISOString(),
    };
    myReports.set(key, report);
    const item = queue.get(key) ?? {
      targetType,
      targetId,
      planId: target.planId,
      preview: target.preview,
      reasons: new Map<string, number>(),
      texts: [],
      firstAt: report.createdAt,
    };
    item.reasons.set(report.reason, (item.reasons.get(report.reason) ?? 0) + 1);
    if (report.text !== null) item.texts.push(report.text);
    queue.set(key, item);
    return reply(201, report);
  });

  const asReviewer = (handler: Handler): Handler => {
    return (context) => (reviewer ? handler(context) : fail(404, "NOT_FOUND"));
  };
  const countOf = (item: QueueItem) => [...item.reasons.values()].reduce((sum, n) => sum + n, 0);
  route(
    "GET /v1/revision/denuncias",
    asReviewer(() =>
      reply(200, {
        items: [...queue.entries()]
          .map(([targetKey, item]) => ({
            targetKey,
            targetType: item.targetType,
            targetId: item.targetId,
            planId: item.planId,
            preview: item.preview,
            count: countOf(item),
            reasons: [...item.reasons.entries()].map(([reason, count]) => ({ reason, count })),
            texts: item.texts,
            firstAt: item.firstAt,
          }))
          .sort((a, b) => b.count - a.count || a.firstAt.localeCompare(b.firstAt)),
        nextCursor: null,
      }),
    ),
  );
  route(
    "POST /v1/revision/denuncias/:targetKey",
    asReviewer(({ params, body }) => {
      const key = params["targetKey"] ?? "";
      const action = body["action"];
      const reason = body["reason"];
      if (!TARGET_KEY.test(key)) return fail(400, "INVALID_REQUEST");
      if (action !== "hide" && action !== "dismiss" && action !== "revoke_badge") {
        return fail(400, "INVALID_REQUEST");
      }
      // «Ocultar» y «Quitar la insignia» piden una norma; la insignia, además, un plan.
      if (action !== "dismiss" && !COMMUNITY_RULES.includes(String(reason))) {
        return fail(400, "INVALID_REQUEST");
      }
      // Como la API, la insignia de algo que no es un plan es 400 antes de mirar si hay algo abierto.
      if (action === "revoke_badge" && !key.startsWith("plan:")) {
        return fail(400, "INVALID_REQUEST");
      }
      const item = queue.get(key);
      if (item === undefined) return fail(404, "NOT_FOUND");
      if (action === "revoke_badge") {
        if (!verified.has(item.targetId)) return fail(409, "INVALID_REQUEST");
        verified.delete(item.targetId);
      }
      if (action === "hide") {
        if (item.targetType === "plan") removedPlans.add(item.targetId);
        if (item.targetType === "list") lists.hideList(item.targetId);
        const review = item.targetType === "review" ? reviews.get(item.targetId) : undefined;
        if (review !== undefined) reviews.set(review.id, { ...review, status: "hidden" });
        // Una foto retirada: la maqueta no la quita del plan (no sirve imágenes).
      }
      queue.delete(key);
      return reply(204);
    }),
  );

  // --- Avisos de cambio --------------------------------------------------------------------------
  type Notice = {
    id: string;
    planId: string;
    stopId: string;
    kind: string;
    text: string | null;
    createdAt: string;
  };
  const notices: Notice[] = [];
  route("POST /v1/planes/:planId/paradas/:stopId/aviso", ({ params, body }) => {
    const plan = publicPlan(params["planId"]);
    const stop = plan?.itinerary.flatMap((day) => day.stops).find((s) => s.id === params["stopId"]);
    if (plan === undefined || stop === undefined) return fail(404, "NOT_FOUND");
    const text = typeof body["text"] === "string" ? body["text"].trim() : null;
    if (!STOP_NOTICE_KINDS.includes(String(body["kind"])) || (text !== null && text.length > 500)) {
      return fail(400, "INVALID_REQUEST");
    }
    // Solo quien viajó con el plan (también si ya lo reseñó).
    if (tripsWith(plan.id).started.length === 0) return fail(403, "FORBIDDEN");
    const notice: Notice = {
      id: newId(),
      planId: plan.id,
      stopId: stop.id,
      kind: String(body["kind"]),
      text: text === "" ? null : text,
      createdAt: now.toISOString(),
    };
    notices.push(notice);
    return reply(201, notice);
  });

  return {
    /** Lo mío de comunidad para «Descargar mis datos». */
    exportData: () => ({
      reviews: [...reviews.values()]
        .filter((review) => review.author.profileId === USER_ID)
        .map(view),
      reports: [...myReports.values()],
      hiddenCreators: [...hidden].map((profileId) => ({
        profileId,
        createdAt: hiddenSince.get(profileId) ?? now.toISOString(),
      })),
      stopNotices: notices,
    }),
  };
}
