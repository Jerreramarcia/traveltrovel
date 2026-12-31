import kioto from "../../../../contenido/planes/kioto-4-dias.json";
import lisboa from "../../../../contenido/planes/lisboa-3-dias.json";
import marrakech from "../../../../contenido/planes/marrakech-3-dias.json";
import mexico from "../../../../contenido/planes/ciudad-de-mexico-4-dias.json";
import nuevaYork from "../../../../contenido/planes/nueva-york-5-dias.json";
import roma from "../../../../contenido/planes/roma-4-dias.json";
import { USER_ID } from "./fixtures";

/** Marta R., la persona de la maqueta, como autora: sin «Perfil público», el enlace va por id. */
export const MARTA_AUTHOR = {
  kind: "profile" as const,
  name: "Marta R.",
  profileLink: { username: null, profileId: USER_ID },
};
export const LUCIA_ID = "a3000000-0000-4000-8000-000000000001";
export const LUCIA_USERNAME = "lucia.viaja";
/** Lucía F., creadora con «Perfil público»: el enlace lleva su @usuario. Es la autora del plan de Roma. */
export const LUCIA_AUTHOR = {
  kind: "profile" as const,
  name: "Lucía F.",
  profileLink: { username: LUCIA_USERNAME as string | null, profileId: LUCIA_ID },
};
type FixtureAuthor =
  { kind: "app"; name: string; profileLink: null } | typeof MARTA_AUTHOR | typeof LUCIA_AUTHOR;
/** Sin nota todavía: ninguna reseña. */
export const NO_RATING = { average: null, count: 0 };

// Planes de la maqueta: los seis planes de partida de `contenido/planes` en la forma del contrato
// (`Plan` y `PlanSummary`). Públicos: sin sesión ni roles. No sirve imágenes (los planes de partida
// no llevan fotos: la app pinta el degradado de la portada). La búsqueda es la de la API: sin
// mayúsculas ni tildes, sobre título, ciudad, país, resumen y nombres de las paradas.

type Handler = (context: {
  params: Record<string, string>;
  body: Record<string, unknown>;
  query: URLSearchParams;
}) => Response;

export type PlanesDeps = {
  route: (key: string, handler: Handler) => void;
  /** Si el plan está en los guardados de la maqueta (`saved` de la ficha). */
  isSaved?: (planId: string) => boolean;
  /** Si la revisión lo ha destacado o quitado; `undefined`, como venía. */
  featuredOf?: (planId: string) => boolean | undefined;
  reply: (status: number, body?: unknown) => Response;
  fail: (status: number, code: string) => Response;
  /** La nota, la insignia y si el plan sale en las listas de quien mira (`comunidad.ts`). */
  community?: PlanCommunity;
};

type Rated = { id: string; rating: { average: number | null; count: number }; verified: boolean };

/**
 * Lo que `comunidad.ts` añade a los planes: su nota y su insignia, y si se ven (no salen los
 * retirados ni los de creadores que quien mira ha ocultado).
 */
export type PlanCommunity = {
  decorate: <T extends Rated>(plan: T) => T;
  listed: (plan: { id: string; author: { profileLink: { profileId: string } | null } }) => boolean;
};

type SourceStop = {
  hora: string;
  duracionMin: number;
  nombre: string;
  tipo: string;
  barrio: string;
  lat: number;
  lng: number;
  precio: string;
  rincon: boolean;
  queHacer: string;
  consejo?: string;
  trasladoSiguiente?: { modo: string; minutos: number };
};
type SourceDay = {
  dia: number;
  titulo: string;
  excursion?: { destino: string; modo: string; minutosIda: number; porQue: string };
  paradas: SourceStop[];
};
type Source = {
  id: string;
  titulo: string;
  ciudad: string;
  pais: string;
  zonaHoraria: string;
  dias: number;
  resumen: string;
  paraQuien: string;
  categorias: string[];
  ritmo: string;
  mejorEpoca: string;
  presupuestoDiaEur: number | null;
  consejos: string[];
  comprobadoEl: string;
  itinerario: SourceDay[];
};

/** Viajeros que ya usaron cada plan (para ver «126 viajeros» y también el plan sin usos). */
const USES = [126, 84, 0, 31, 12, 0] as const;

type MaquetaMedia = {
  id: string;
  kind: "photo" | "video";
  stopId: string;
  width: number;
  height: number;
  durationSeconds: number | null;
  position: number;
};

const planUuid = (n: number) => `f6a00000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const stopUuid = (plan: number, day: number, stop: number) =>
  `f6b00000-${String(plan).padStart(4, "0")}-4000-8000-${String(day * 100 + stop).padStart(12, "0")}`;

function toPlan(source: Source, index: number, uses: number) {
  const id = planUuid(index + 1);
  const stops = source.itinerario.reduce((total, day) => total + day.paradas.length, 0);
  const summary = {
    id,
    title: source.titulo,
    city: source.ciudad,
    country: source.pais,
    days: source.dias,
    stops,
    categories: source.categorias,
    author: { kind: "app", name: "TravelTrovel", profileLink: null } as FixtureAuthor,
    uses,
    cover: null as MaquetaMedia | null,
    featured: true,
    verified: false,
    rating: NO_RATING as { average: number | null; count: number },
  };
  return {
    ...summary,
    version: 1,
    summary: source.resumen,
    forWhom: source.paraQuien,
    pace: source.ritmo,
    bestTime: source.mejorEpoca,
    budgetPerDayEur: source.presupuestoDiaEur,
    tips: source.consejos,
    checkedOn: source.comprobadoEl,
    timeZone: source.zonaHoraria,
    itinerary: source.itinerario.map((day) => ({
      day: day.dia,
      title: day.titulo,
      excursion:
        day.excursion === undefined
          ? null
          : {
              destination: day.excursion.destino,
              mode: day.excursion.modo,
              minutesOneWay: day.excursion.minutosIda,
              why: day.excursion.porQue,
            },
      stops: day.paradas.map((stop, position) => ({
        id: stopUuid(index + 1, day.dia, position + 1),
        // Versión 1: cada parada es su propio linaje.
        originStopId: stopUuid(index + 1, day.dia, position + 1),
        time: stop.hora,
        durationMinutes: stop.duracionMin,
        name: stop.nombre,
        kind: stop.tipo,
        neighborhood: stop.barrio,
        lat: stop.lat,
        lng: stop.lng,
        priceLevel: stop.precio,
        isHiddenGem: stop.rincon,
        whatToDo: stop.queHacer,
        tip: stop.consejo ?? null,
        travelToNext:
          stop.trasladoSiguiente === undefined
            ? null
            : {
                mode: stop.trasladoSiguiente.modo,
                minutes: stop.trasladoSiguiente.minutos,
                note: null as string | null,
              },
      })),
    })),
    media: [] as MaquetaMedia[],
    hiddenByAuthor: false,
    saved: false,
  };
}

type FixturePlan = ReturnType<typeof toPlan>;
type FixtureSummary = Omit<
  FixturePlan,
  | "version"
  | "summary"
  | "forWhom"
  | "pace"
  | "bestTime"
  | "budgetPerDayEur"
  | "tips"
  | "checkedOn"
  | "timeZone"
  | "itinerary"
  | "media"
  | "hiddenByAuthor"
  | "saved"
>;

const mediaUuid = (n: number) => `f6c00000-0001-4000-8000-${String(n).padStart(12, "0")}`;

/**
 * El primer plan con las fotos y el vídeo de quien lo hizo (Marta R.), para ver la ficha con
 * galería, carrusel y visor: tres fotos por parada, hasta 14, y un vídeo de 24 s en la segunda
 * parada. Los demás planes de partida no llevan fotos. La maqueta no sirve imágenes: la app pinta
 * el degradado de cada hueco.
 */
function withPhotos(plan: FixturePlan): FixturePlan {
  const stops = plan.itinerary.flatMap((day) => day.stops);
  const media: MaquetaMedia[] = [];
  let next = 1;
  let photoCount = 0;
  for (const [position, stop] of stops.entries()) {
    const photos = Math.min(3, 14 - photoCount);
    photoCount += photos;
    for (let i = 0; i < photos; i++) {
      media.push({
        id: mediaUuid(next++),
        kind: "photo",
        stopId: stop.id,
        width: 1600,
        height: 1200,
        durationSeconds: null,
        position: i,
      });
    }
    if (position === 1) {
      media.push({
        id: mediaUuid(next++),
        kind: "video",
        stopId: stop.id,
        width: 1280,
        height: 720,
        durationSeconds: 24,
        position: photos,
      });
    }
  }
  return {
    ...plan,
    author: MARTA_AUTHOR,
    cover: media[0] ?? null,
    media,
  };
}

/** Los seis planes de partida, en el orden de la lista (los más usados primero). */
export function fixturePlans(): FixturePlan[] {
  const sources = [lisboa, kioto, roma, mexico, marrakech, nuevaYork] as unknown as Source[];
  return sources.map((source, index) => {
    const plan = toPlan(source, index, USES[index] ?? 0);
    if (index === 0) return withPhotos(plan);
    // Roma es de Lucía, la creadora con perfil público.
    return index === 2 ? { ...plan, author: LUCIA_AUTHOR } : plan;
  });
}

/** El plan como lo lista la API (sin lo de la ficha). */
export const summarizePlan = (plan: FixturePlan): FixtureSummary => ({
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
});

/** Minúsculas y sin tildes, para buscar «gastronomia» y encontrar «Gastronomía». */
const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

function matches(plan: FixturePlan, query: string): boolean {
  const words = fold(query).split(/\s+/).filter(Boolean);
  const haystack = fold(
    [
      plan.title,
      plan.city,
      plan.country,
      plan.summary,
      ...plan.itinerary.flatMap((day) => day.stops.map((stop) => stop.name)),
    ].join(" "),
  );
  return words.every((word) => haystack.includes(word));
}

/** El orden de «Mejor valorados» (spec 6b §6.3). */
function bestRated(a: Rated & { uses: number }, b: Rated & { uses: number }): number {
  const rankedA = a.rating.count >= 3;
  const rankedB = b.rating.count >= 3;
  if (rankedA !== rankedB) return rankedA ? -1 : 1;
  if (!rankedA) return b.uses - a.uses;
  return (b.rating.average ?? 0) - (a.rating.average ?? 0) || b.rating.count - a.rating.count;
}

const DURATION_MATCH: Record<string, (days: number) => boolean> = {
  "1": (days) => days === 1,
  "2": (days) => days === 2,
  "3": (days) => days === 3,
  "4+": (days) => days >= 4,
};

export function registerPlanes({ route, reply, fail, isSaved, featuredOf, community }: PlanesDeps) {
  const decorate = <T extends Rated>(plan: T): T => community?.decorate(plan) ?? plan;
  const plans = fixturePlans();

  route("GET /v1/planes", ({ query }) => {
    const q = query.get("q")?.trim() ?? "";
    const category = query.get("categoria");
    const duration = query.get("duracion");
    const featured = query.get("destacados");
    const order = query.get("order");
    const verified = query.get("verified");
    const minRating = query.get("minRating") === null ? null : Number(query.get("minRating"));
    // Como el contrato: entre 1 y 5; si no, petición inválida.
    if (minRating !== null && !(minRating >= 1 && minRating <= 5)) {
      return fail(400, "INVALID_REQUEST");
    }
    const limit = Math.min(Number(query.get("limit") ?? 20) || 20, 50);
    const offset = Number(query.get("cursor") ?? 0) || 0;
    let found = plans
      .map(decorate)
      .filter(
        (plan) =>
          (community?.listed(plan) ?? true) &&
          (verified !== "true" || plan.verified) &&
          (minRating === null ||
            (plan.rating.count >= 1 && (plan.rating.average ?? 0) >= minRating)) &&
          (q === "" || matches(plan, q)) &&
          (category === null || plan.categories.includes(category)) &&
          (duration === null || (DURATION_MATCH[duration]?.(plan.days) ?? true)) &&
          (featured !== "true" || plan.featured),
      );
    // «Mejor valorados»: primero los de 3 reseñas o más, por nota y por número; después el resto,
    // por usos. Sin texto, los más usados primero; con él, los que lo llevan en el título antes.
    found =
      order === "best_rated"
        ? [...found].sort(bestRated)
        : q === ""
          ? [...found].sort((a, b) => b.uses - a.uses)
          : [...found].sort(
              (a, b) =>
                Number(fold(b.title).includes(fold(q))) - Number(fold(a.title).includes(fold(q))),
            );
    const page = found.slice(offset, offset + limit);
    const next = offset + limit;
    return reply(200, {
      plans: page.map(summarizePlan),
      nextCursor: next < found.length ? String(next) : null,
    });
  });

  route("GET /v1/planes/:planId", ({ params }) => {
    const plan = plans.find((candidate) => candidate.id === params["planId"]);
    return plan === undefined
      ? fail(404, "NOT_FOUND")
      : reply(200, {
          ...decorate(plan),
          featured: featuredOf?.(plan.id) ?? plan.featured,
          saved: isSaved?.(plan.id) ?? false,
        });
  });
}
