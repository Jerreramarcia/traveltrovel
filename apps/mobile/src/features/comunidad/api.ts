import type { paths } from "@app/contracts/client";
import { apiBaseUrl, getApiClient, getUploadClient } from "../../lib/api";
import { guarded } from "../../lib/apiResult";
import { localFilePart } from "../../lib/localFilePart";

// Llamadas de comunidad: reseñas, creadores ocultos, página del creador, denuncias, avisos de cambio,
// la bandeja de moderación y las listas públicas. Ninguna lanza: devuelven `ApiResult`. Leer reseñas,
// perfiles y listas públicas no necesita sesión (con ella la API añade lo mío); escribir, sí. Los
// tipos salen del cliente generado.

type Json<T> = T extends { content: { "application/json": infer B } } ? B : never;
type Body<T> = T extends { requestBody?: infer R } ? Json<NonNullable<R>> : never;

const REVIEWS = "/v1/planes/{planId}/resenas";
const REVIEW_PHOTOS = "/v1/planes/{planId}/resenas/fotos";
const REVIEW = "/v1/resenas/{reviewId}";
const HIDDEN = "/v1/creadores-ocultos";
const HIDDEN_ONE = "/v1/creadores-ocultos/{profileId}";
const CREATOR = "/v1/creadores/{profileId}";
const PROFILE = "/v1/perfil/{username}";
const REPORTS = "/v1/denuncias";
const QUEUE = "/v1/revision/denuncias";
const MODERATE = "/v1/revision/denuncias/{targetKey}";
const STOP_NOTICE = "/v1/planes/{planId}/paradas/{stopId}/aviso";
const PUBLIC_LIST = "/v1/listas/{listId}";

export type ReviewList = Json<paths[typeof REVIEWS]["get"]["responses"][200]>;
export type Review = ReviewList["reviews"][number];
export type RatingSummary = ReviewList["summary"];
export type ReviewPermission = ReviewList["permission"];
export type ReviewTag = Review["tags"][number];
export type ReviewFilter = "all" | "photos";
export type CreateReviewInput = Body<paths[typeof REVIEWS]["post"]>;
export type ReviewContent = Body<paths[typeof REVIEW]["patch"]>;
export type ReviewMediaInput = ReviewContent["media"][number];
export type HiddenCreator = Json<paths[typeof HIDDEN]["get"]["responses"][200]>["creators"][number];
export type CreatorPage = Json<paths[typeof CREATOR]["get"]["responses"][200]>;
/** Cómo se abre la página de un creador: por `@usuario` (perfil público) o por su id. */
export type CreatorRef = { profileId: string } | { username: string };
export type CreateReportInput = Body<paths[typeof REPORTS]["post"]>;
export type Report = Json<paths[typeof REPORTS]["post"]["responses"][201]>;
export type ReportTarget = Report["targetType"];
export type ModerationQueue = Json<paths[typeof QUEUE]["get"]["responses"][200]>;
export type ModerationItem = ModerationQueue["items"][number];
export type ModerateInput = Body<paths[typeof MODERATE]["post"]>;
export type StopNoticeInput = Body<paths[typeof STOP_NOTICE]["post"]>;
export type StopNotice = Json<paths[typeof STOP_NOTICE]["post"]["responses"][201]>;
export type StopNoticeKind = StopNotice["kind"];
export type PublicList = Json<paths[typeof PUBLIC_LIST]["get"]["responses"][200]>;
export type PublicListItem = PublicList["items"][number];

/** Una página de reseñas de un plan, con la nota y si puedo reseñar. */
export const listReviews = async (planId: string, filter: ReviewFilter, cursor: string | null) =>
  await guarded(
    async () =>
      await getApiClient().GET(REVIEWS, {
        params: {
          path: { planId },
          query: { filter, ...(cursor === null ? {} : { cursor }) },
        },
      }),
  );

/** Publica mi reseña (una por plan: la segunda es 409 `ALREADY_REVIEWED`). */
export const createReview = async (planId: string, body: CreateReviewInput) =>
  await guarded(
    async () => await getApiClient().POST(REVIEWS, { params: { path: { planId } }, body }),
  );

/** Edita mi reseña. Una oculta por moderación no se edita (404). */
export const updateReview = async (reviewId: string, body: ReviewContent) =>
  await guarded(
    async () => await getApiClient().PATCH(REVIEW, { params: { path: { reviewId } }, body }),
  );

export const deleteReview = async (reviewId: string) =>
  await guarded<undefined>(
    async () => await getApiClient().DELETE(REVIEW, { params: { path: { reviewId } } }),
  );

type ReviewPhotoBody = NonNullable<
  paths[typeof REVIEW_PHOTOS]["post"]["requestBody"]
>["content"]["multipart/form-data"];

/** Una foto de la galería para la reseña, ya sin metadatos y con su miniatura. */
export type ReviewPhotoInput = {
  id: string;
  width: number;
  height: number;
  people: "none" | "blurred" | "permission";
  /** La foto del álbum del viaje de la que sale la difuminada (se quita con ella). */
  blurredFrom?: string | undefined;
  image: string;
  thumb: string;
};

/** Sube una foto de la reseña: queda pendiente 24 h hasta que la reseña la usa (`kind: "upload"`). */
export const uploadReviewPhoto = async (planId: string, photo: ReviewPhotoInput) => {
  const form = new FormData();
  form.append("id", photo.id);
  form.append("width", String(photo.width));
  form.append("height", String(photo.height));
  form.append("people", photo.people);
  if (photo.blurredFrom !== undefined) form.append("blurredFrom", photo.blurredFrom);
  form.append(
    "image",
    localFilePart({ uri: photo.image, name: `${photo.id}.jpg`, type: "image/jpeg" }),
  );
  form.append(
    "thumb",
    localFilePart({ uri: photo.thumb, name: `${photo.id}-thumb.jpg`, type: "image/jpeg" }),
  );
  return await guarded(
    async () =>
      await getUploadClient().POST(REVIEW_PHOTOS, {
        params: { path: { planId } },
        body: form as unknown as ReviewPhotoBody,
      }),
  );
};

/** Dirección pública de una foto de reseña (o su miniatura), sin sesión. */
export function reviewPhotoUri(reviewId: string, mediaId: string, variant: "main" | "preview") {
  return `${apiBaseUrl()}/v1/resenas/${encodeURIComponent(reviewId)}/fotos/${encodeURIComponent(mediaId)}/${variant}`;
}

export const listHiddenCreators = async () =>
  await guarded(async () => await getApiClient().GET(HIDDEN));

/** Deja de ver sus planes y sus reseñas (idempotente). La otra persona no lo sabe. */
export const hideCreator = async (profileId: string) =>
  await guarded<undefined>(
    async () => await getApiClient().PUT(HIDDEN_ONE, { params: { path: { profileId } } }),
  );

export const unhideCreator = async (profileId: string) =>
  await guarded<undefined>(
    async () => await getApiClient().DELETE(HIDDEN_ONE, { params: { path: { profileId } } }),
  );

/** La página de un creador, por id o por `@usuario` (solo con «Perfil público»). */
export const getCreatorPage = async (ref: CreatorRef) =>
  await guarded(async () =>
    "username" in ref
      ? await getApiClient().GET(PROFILE, { params: { path: { username: ref.username } } })
      : await getApiClient().GET(CREATOR, { params: { path: { profileId: ref.profileId } } }),
  );

/** Denuncia algo (200 si ya lo había denunciado: la misma denuncia). */
export const createReport = async (body: CreateReportInput) =>
  await guarded(async () => await getApiClient().POST(REPORTS, { body }));

/** La bandeja de moderación (solo revisoras: al resto, 404). */
export const getModerationQueue = async (cursor: string | null) =>
  await guarded(
    async () =>
      await getApiClient().GET(QUEUE, {
        params: { query: cursor === null ? {} : { cursor } },
      }),
  );

/** Decide sobre lo denunciado: «Ocultar» y «Quitar la insignia» piden una norma. */
export const moderate = async (targetKey: string, body: ModerateInput) =>
  await guarded<undefined>(
    async () => await getApiClient().POST(MODERATE, { params: { path: { targetKey } }, body }),
  );

/** «Avisar de un cambio» en una parada (solo quien viajó con el plan). */
export const createStopNotice = async (planId: string, stopId: string, body: StopNoticeInput) =>
  await guarded(
    async () =>
      await getApiClient().POST(STOP_NOTICE, { params: { path: { planId, stopId } }, body }),
  );

/** Una lista pública por su enlace, sin sesión. */
export const getPublicList = async (listId: string) =>
  await guarded(
    async () => await getApiClient().GET(PUBLIC_LIST, { params: { path: { listId } } }),
  );
