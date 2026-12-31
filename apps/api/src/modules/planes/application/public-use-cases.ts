import type { Plan, PlanMedia, PlanSummary } from "@app/contracts";
import { DomainError } from "@app/shared";
import { selectedMedia } from "../domain/draft.js";
import {
  isPublic,
  isWithdrawn,
  ratingOf,
  type PlanVersion,
  type Plan as PlanRecord,
  type PlanDurationFilter,
  type PlanSummaryRow,
  lineageOf,
} from "../domain/plan.js";
import {
  APP_AUTHOR_NAME,
  type AuthorNames,
  type HiddenCreators,
  type PlanMediaFile,
  type PlanMediaItem,
  type PlanMediaReader,
  type SavedPlans,
} from "./ports.js";
import type { PlanRepository } from "./plan-repository.js";
import type { SearchIndex } from "./search-index.js";

export type PublicPlanDeps = {
  plans: PlanRepository;
  search: SearchIndex;
  media: PlanMediaReader;
  saved: SavedPlans;
  authors: AuthorNames;
  /** Los creadores que oculta quien busca: sus planes no salen en la lista ni en la búsqueda. */
  hidden: HiddenCreators;
};

export type PublicListQuery = {
  q?: string;
  categoria?: string;
  duracion?: PlanDurationFilter;
  /** Solo `true` filtra; `false` es lo mismo que no decir nada. */
  destacados?: boolean;
  /** `best_rated`: «Mejor valorados». */
  order?: "relevance" | "best_rated";
  /** Solo `true` filtra: «Solo Plan probado». */
  verified?: boolean;
  /** «Valoración de 4,5 o más»: nota mínima, con al menos una reseña. */
  minRating?: number;
  cursor?: string;
  limit: number;
};

export type MediaVariant = "imagen" | "miniatura" | "video" | "portada";

/**
 * Quien mira: su perfil (o `null` sin sesión), o una función que lo busca. Los ficheros pasan por
 * aquí miles de veces y solo los de un plan oculto necesitan saber quién pide: se busca entonces.
 */
export type Viewer = string | null | (() => Promise<string | null>);

const notFound = () => new DomainError("NOT_FOUND", "No encontrado", 404);

const mediaOf = (m: PlanMediaItem): PlanMedia => ({
  id: m.id,
  kind: m.kind,
  stopId: m.stopId,
  width: m.width,
  height: m.height,
  durationSeconds: m.durationSeconds,
  position: m.position,
});

/** La portada: la primera foto, o el primer medio si solo hay vídeos. */
const coverOf = (media: PlanMediaItem[]): PlanMedia | null => {
  const first = media.find((m) => m.kind === "photo") ?? media[0];
  return first ? mediaOf(first) : null;
};

/** El autor de un plan con el enlace a su página (`null` en los de la app o si se borró la cuenta). */
export async function authorOf(
  deps: Pick<PublicPlanDeps, "authors">,
  plan: { authorKind: "app" | "profile"; authorProfileId: string | null },
): Promise<PlanSummary["author"]> {
  if (plan.authorKind === "app") return { kind: "app", name: APP_AUTHOR_NAME, profileLink: null };
  const found = plan.authorProfileId ? await deps.authors.profileOf(plan.authorProfileId) : null;
  return { kind: "profile", name: found?.name ?? "", profileLink: found?.link ?? null };
}

/**
 * Los medios que se enseñan de una versión publicada: solo los que elige su selección (la del
 * borrador de esa versión). Sin selección, ninguno: una fila que se debía retirar tras confirmar y
 * no se pudo nunca sale al público.
 */
export async function publishedMediaOf(
  deps: Pick<PublicPlanDeps, "plans" | "media">,
  planId: string,
  version: number,
): Promise<PlanMediaItem[]> {
  const [draft, rows] = await Promise.all([
    deps.plans.getDraft(planId, version),
    deps.media.listForPlan(planId, version),
  ]);
  return selectedMedia(draft?.selection ?? [], rows);
}

async function summaryOf(
  deps: Pick<PublicPlanDeps, "plans" | "media" | "authors">,
  row: PlanSummaryRow,
): Promise<PlanSummary> {
  const { plan, version } = row;
  const media = await publishedMediaOf(deps, plan.id, version.version);
  return {
    id: plan.id,
    title: version.title,
    city: version.city,
    country: version.country,
    days: version.days,
    stops: version.stops,
    categories: version.categories as PlanSummary["categories"],
    author: await authorOf(deps, plan),
    uses: plan.uses,
    cover: coverOf(media),
    featured: plan.featured,
    verified: plan.verified === true,
    rating: ratingOf(plan),
  };
}

/**
 * Planes publicados: búsqueda y filtros en el índice, la tarjeta de cada uno en el repositorio. Con
 * sesión, sin los planes de los creadores que `viewer` ha ocultado (se piden antes de buscar).
 */
export async function listPublicPlans(
  deps: PublicPlanDeps,
  query: PublicListQuery,
  viewer: string | null = null,
): Promise<{ plans: PlanSummary[]; nextCursor: string | null }> {
  const hidden = viewer === null ? [] : await deps.hidden.of(viewer);
  const found = await deps.search.search({
    ...(query.q === undefined ? {} : { q: query.q }),
    ...(query.categoria === undefined ? {} : { categories: [query.categoria] }),
    ...(query.duracion === undefined ? {} : { duration: query.duracion }),
    ...(query.destacados === true ? { featured: true } : {}),
    ...(query.verified === true ? { verified: true } : {}),
    ...(query.minRating === undefined ? {} : { minRating: query.minRating }),
    ...(query.order === undefined ? {} : { order: query.order }),
    ...(hidden.length === 0 ? {} : { excludeAuthors: hidden }),
    ...(query.cursor === undefined ? {} : { cursor: query.cursor }),
    limit: query.limit,
  });
  // El índice puede ir un paso por detrás (un plan recién ocultado): la lectura manda.
  const rows = (await deps.plans.listSummaries(found.ids)).filter(
    (r) =>
      isPublic(r.plan) &&
      (r.plan.authorProfileId === null || !hidden.includes(r.plan.authorProfileId)),
  );
  const plans: PlanSummary[] = [];
  for (const row of rows) plans.push(await summaryOf(deps, row));
  return { plans, nextCursor: found.nextCursor };
}

/** Lo que la página de un creador cuenta de sus planes (spec 6b §2.3.2). */
export type CreatorStats = {
  /** Las tarjetas de sus planes publicados y visibles, el más reciente primero. */
  plans: PlanSummary[];
  /** `plans`: cuántos son; `travelers`: la suma de sus usos. */
  counters: { plans: number; travelers: number };
  /** «Dónde ha estado»: países distintos y ciudades distintas (ciudad y país). */
  places: { countries: number; cities: number };
  /** Cuántos llevan «Plan probado»; `null` si ninguno. */
  verifiedTrips: number | null;
};

/**
 * Los números de la página de un creador, contados solo con sus planes publicados y visibles (ni
 * ocultos, ni retirados, ni sin publicar): nunca con sus viajes, que son privados.
 */
export async function creatorStats(
  deps: Pick<PublicPlanDeps, "plans" | "media" | "authors">,
  profileId: string,
): Promise<CreatorStats> {
  const visible = (await deps.plans.listByAuthor(profileId)).filter(isPublic);
  const rows = (await deps.plans.listSummaries(visible.map((p) => p.id))).filter((r) =>
    isPublic(r.plan),
  );
  const plans: PlanSummary[] = [];
  for (const row of rows) plans.push(await summaryOf(deps, row));
  const countries = new Set(rows.map((r) => r.version.country));
  // Una ciudad es su nombre en su país: Valencia (ES) y Valencia (VE) son dos.
  const cities = new Set(rows.map((r) => JSON.stringify([r.version.city, r.version.country])));
  const verified = rows.filter((r) => r.plan.verified === true).length;
  return {
    plans,
    counters: { plans: rows.length, travelers: rows.reduce((sum, r) => sum + r.plan.uses, 0) },
    places: { countries: countries.size, cities: cities.size },
    verifiedTrips: verified === 0 ? null : verified,
  };
}

/**
 * Lo que puede ver `viewer` (sin sesión, `null`) de un plan: la versión publicada de un plan
 * público; la de uno oculto por su autor o retirado por moderación, solo su autor y quien lo guardó
 * (con el aviso: `hiddenByAuthor`). Cualquier otro caso es 404.
 */
export async function visiblePublishedVersion(
  deps: Pick<PublicPlanDeps, "plans" | "saved">,
  viewerOf: Viewer,
  planId: string,
  /** La ficha dice si la guardé; un fichero solo lo mira si el plan está oculto. */
  needSaved: boolean,
): Promise<{
  plan: PlanRecord;
  version: number;
  hiddenByAuthor: boolean;
  saved: boolean;
}> {
  const plan = await deps.plans.findById(planId);
  if (!plan || plan.publishedVersion === null) throw notFound();
  const hiddenByAuthor = isWithdrawn(plan);
  if (!hiddenByAuthor && !needSaved) {
    return { plan, version: plan.publishedVersion, hiddenByAuthor, saved: false };
  }
  const viewer = typeof viewerOf === "function" ? await viewerOf() : viewerOf;
  const saved = viewer !== null && (await deps.saved.isSaved(viewer, planId));
  if (hiddenByAuthor) {
    const isAuthor =
      viewer !== null && plan.authorKind === "profile" && plan.authorProfileId === viewer;
    if (!isAuthor && !saved) throw notFound();
  }
  return { plan, version: plan.publishedVersion, hiddenByAuthor, saved };
}

/** La ficha de la versión publicada de un plan, sin `sources`. */
export async function getPublicPlan(
  deps: PublicPlanDeps,
  viewer: Viewer,
  planId: string,
): Promise<Plan> {
  const seen = await visiblePublishedVersion(deps, viewer, planId, true);
  const version = await deps.plans.getVersion(planId, seen.version);
  // Por si algo apuntara a una versión sin aprobar: lo público es solo lo publicado.
  if (!version || version.state !== "published") throw notFound();
  const media = await publishedMediaOf(deps, planId, seen.version);
  return planViewOf(deps, seen.plan, version, media, seen);
}

/** La ficha de una versión ya cargada, sin `sources`. */
export async function planViewOf(
  deps: Pick<PublicPlanDeps, "authors">,
  plan: PlanRecord,
  version: PlanVersion,
  media: PlanMediaItem[],
  flags: { hiddenByAuthor: boolean; saved: boolean },
): Promise<Plan> {
  const seen = { plan, ...flags };
  return {
    id: seen.plan.id,
    title: version.title,
    city: version.city,
    country: version.country,
    days: version.itinerary.length,
    stops: version.itinerary.reduce((sum, d) => sum + d.stops.length, 0),
    categories: version.categories as Plan["categories"],
    author: await authorOf(deps, seen.plan),
    uses: seen.plan.uses,
    cover: coverOf(media),
    featured: seen.plan.featured,
    verified: seen.plan.verified === true,
    rating: ratingOf(seen.plan),
    version: version.version,
    summary: version.summary,
    forWhom: version.forWhom,
    pace: version.pace as Plan["pace"],
    bestTime: version.bestTime,
    budgetPerDayEur: version.budgetPerDayEur,
    tips: version.tips,
    checkedOn: version.checkedOn,
    timeZone: version.timeZone,
    itinerary: version.itinerary.map((d) => ({
      day: d.day,
      title: d.title,
      excursion: d.excursion as Plan["itinerary"][number]["excursion"],
      stops: d.stops.map((s) => ({
        id: s.id,
        time: s.time,
        durationMinutes: s.durationMinutes,
        name: s.name,
        kind: s.kind,
        neighborhood: s.neighborhood,
        lat: s.lat,
        lng: s.lng,
        priceLevel: s.priceLevel as Plan["itinerary"][number]["stops"][number]["priceLevel"],
        isHiddenGem: s.isHiddenGem,
        whatToDo: s.whatToDo,
        tip: s.tip,
        travelToNext: s.travelToNext as Plan["itinerary"][number]["stops"][number]["travelToNext"],
        originStopId: lineageOf(s),
      })),
    })),
    media: media.map(mediaOf),
    hiddenByAuthor: seen.hiddenByAuthor,
    saved: seen.saved,
  };
}

const KIND_OF_VARIANT: Record<MediaVariant, "photo" | "video"> = {
  imagen: "photo",
  miniatura: "photo",
  video: "video",
  portada: "video",
};

/**
 * Un fichero de la versión publicada de un plan. `publicCache` es `true` si se puede guardar en
 * cachés compartidas (el plan es público); en uno oculto o en una versión sin aprobar, no. Los
 * ficheros de una versión sin aprobar (borrador, en revisión o rechazada) solo los sirve a su
 * autor y a las cuentas revisoras; para cualquier otra persona son un 404.
 */
export async function getPublicPlanMedia(
  deps: PublicPlanDeps,
  viewer: Viewer,
  planId: string,
  mediaId: string,
  variant: MediaVariant,
  rangeHeader?: string,
): Promise<{ file: PlanMediaFile; kind: "photo" | "video"; publicCache: boolean }> {
  const seen = await visiblePublishedVersion(deps, viewer, planId, false).catch(
    (error: unknown) => {
      if (error instanceof DomainError && error.status === 404) return null;
      throw error;
    },
  );
  let version = seen?.version ?? null;
  let publicCache = seen !== null && !seen.hiddenByAuthor;
  let item: PlanMediaItem | undefined;
  if (seen) {
    // Por si algo apuntara a una versión sin aprobar: lo público es solo lo publicado.
    const row = await deps.plans.getVersion(planId, seen.version);
    if (row?.state === "published") {
      item = (await publishedMediaOf(deps, planId, seen.version)).find((m) => m.id === mediaId);
    }
  }
  if (!item) {
    // Un medio de una versión sin aprobar no está en la lista de la publicada.
    const draft = await unapprovedVersionOf(deps, viewer, planId);
    if (draft === null) throw notFound();
    item = (await deps.media.listForPlan(planId, draft)).find((m) => m.id === mediaId);
    version = draft;
    publicCache = false;
  }
  if (!item || version === null || item.kind !== KIND_OF_VARIANT[variant]) throw notFound();
  const wantsPreview = variant === "miniatura" || variant === "portada";
  const file = await deps.media.serve(
    planId,
    version,
    mediaId,
    wantsPreview ? "preview" : "main",
    wantsPreview ? undefined : rangeHeader,
  );
  if (!file) throw notFound();
  return { file, kind: item.kind, publicCache };
}

/** La versión en curso sin aprobar de un plan, si quien pide es su autor o una cuenta revisora. */
async function unapprovedVersionOf(
  deps: Pick<PublicPlanDeps, "plans">,
  viewerOf: Viewer,
  planId: string,
): Promise<number | null> {
  const plan = await deps.plans.findById(planId);
  if (!plan || plan.currentVersion === plan.publishedVersion) return null;
  const viewer = typeof viewerOf === "function" ? await viewerOf() : viewerOf;
  if (viewer === null) return null;
  const isAuthor = plan.authorKind === "profile" && plan.authorProfileId === viewer;
  if (!isAuthor && !(await deps.plans.isReviewer(viewer))) return null;
  return plan.currentVersion;
}
