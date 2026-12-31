import {
  PHOTO_MAX_BYTES,
  THUMB_MAX_BYTES,
  createReportRoute,
  createReviewRoute,
  createStopNoticeRoute,
  deleteReviewRoute,
  getReviewMediaRoute,
  hideCreatorRoute,
  listHiddenCreatorsRoute,
  listReviewsRoute,
  moderateRoute,
  moderationQueueRoute,
  unhideCreatorRoute,
  updateReviewRoute,
  uploadReviewPhotoRoute,
} from "@app/contracts";
import { DomainError } from "@app/shared";
import type { OpenAPIHono } from "@hono/zod-openapi";
import type { Context } from "hono";
import { optionalUser, requireAuth, verify } from "../../../platform/auth-middleware.js";
import type { DataExportRegistry } from "../../../platform/data-export.js";
import type { EventBus } from "../../../platform/events.js";
import type { Logger } from "../../../platform/observability.js";
import type { RateLimiter } from "../../../platform/rate-limit.js";
import { readUpload, uploadBodyLimit } from "../../../platform/upload.js";
import type { AuthProvider } from "../../identidad/index.js";
import {
  currentProfile,
  ensureProfile,
  requireProfile,
  type EnsureProfileDeps,
} from "../../perfil/index.js";
import { registerComunidadAccount } from "../application/account.js";
import { hideCreator, listHiddenCreators, unhideCreator } from "../application/hidden-creators.js";
import { moderate, moderationQueue } from "../application/moderation-use-cases.js";
import type { ModerationTargets, PlanStops, ReviewerCheck } from "../application/ports.js";
import type { ReportRepository } from "../application/report-repository.js";
import { createReport, type ModerationUseCaseDeps } from "../application/report-use-cases.js";
import { createStopNotice } from "../application/stop-notice-use-cases.js";
import {
  createReview,
  deleteReview,
  listReviews,
  serveReviewMedia,
  updateReview,
  uploadReviewPhoto,
  type ReviewUseCaseDeps,
} from "../application/review-use-cases.js";

/**
 * Límites de `comunidad`; todos caben en los bindings que ya existen (5 y 30 por 60 s).
 * - `reviewCreatePerProfile`: publicar reseñas (además del tope diario, contado en la base).
 * - `reviewEditPerProfile`: editarlas (cada edición puede copiar hasta 6 fotos en R2).
 * - `reviewPhotoUploadPerProfile`: subir fotos de reseña.
 * - `reviewReadPerIp` / `reviewReadPerProfile`: leer las reseñas de un plan, sin y con sesión. Las
 *   fotos no cuentan, como las de los planes.
 * - `reportCreatePerProfile` / `stopNoticeCreatePerProfile`: denunciar y avisar de un cambio
 *   (además del tope diario de cada uno, contado en la base).
 */
export const COMUNIDAD_RATE_POLICIES = {
  reviewCreatePerProfile: { limit: 5, windowSeconds: 60 },
  reviewEditPerProfile: { limit: 5, windowSeconds: 60 },
  reviewPhotoUploadPerProfile: { limit: 30, windowSeconds: 60 },
  reviewReadPerIp: { limit: 30, windowSeconds: 60 },
  reviewReadPerProfile: { limit: 30, windowSeconds: 60 },
  reportCreatePerProfile: { limit: 5, windowSeconds: 60 },
  stopNoticeCreatePerProfile: { limit: 5, windowSeconds: 60 },
} as const;

export type ComunidadRoutesDeps = ReviewUseCaseDeps & {
  /** Con `subscribe`: escucha el borrado de cuenta y el de un plan. */
  events: EventBus;
  dataExport: DataExportRegistry;
  logger: Pick<Logger, "error">;
  reports: ReportRepository;
  targets: ModerationTargets;
  reviewers: ReviewerCheck;
  stops: PlanStops;
  rateLimiter: RateLimiter;
  auth: AuthProvider;
  profileDeps: EnsureProfileDeps;
};

/** La foto grande y la miniatura van en la misma petición. */
const UPLOAD_MAX_BYTES = PHOTO_MAX_BYTES + THUMB_MAX_BYTES;

/**
 * Una hora en cachés: si la reseña se oculta o se borra, su foto deja de servirse pronto también
 * fuera de la API.
 */
const MEDIA_CACHE = "public, max-age=3600";

const clientIp = (c: Context) => c.req.header("cf-connecting-ip") ?? "unknown";

/**
 * Rutas de `comunidad`: reseñas (leer sin sesión, escribir con ella), sus fotos (sin sesión
 * mientras la reseña sea visible), «Creadores ocultos», denuncias, la bandeja de moderación (solo
 * revisoras; al resto, 404) y «Avisar de un cambio». Engancha también el borrado de cuenta, el de un
 * plan y la sección `comunidad` de la descarga de datos.
 */
export function registerComunidadRoutes(app: OpenAPIHono, deps: ComunidadRoutesDeps): void {
  registerComunidadAccount(deps);
  const verifier = verify(deps.auth);
  const auth = requireAuth(verifier);
  const profile = requireProfile(deps.profileDeps);
  // Solo escribir pide sesión, en cada ruta: la lista y las fotos cuelgan de los mismos caminos y
  // son públicas.
  const session = [auth, profile];
  const moderation: ModerationUseCaseDeps = { ...deps, reviews: deps.repo };
  app.use("/v1/creadores-ocultos", auth, profile);
  app.use("/v1/creadores-ocultos/*", auth, profile);

  const allow = async (key: string, policy: { limit: number; windowSeconds: number }) => {
    const { allowed } = await deps.rateLimiter.hit(key, policy.limit, policy.windowSeconds);
    if (!allowed) throw new DomainError("RATE_LIMITED", "Demasiadas peticiones", 429);
  };

  /** El perfil de quien mira, o `null` sin sesión válida o con la cuenta borrada. */
  const viewerOf = async (c: Context): Promise<string | null> => {
    const user = await optionalUser(verifier, c);
    if (!user) return null;
    const found = await ensureProfile(deps.profileDeps, user.authId, { name: "" });
    return found.deletedAt ? null : found.id;
  };

  app.openapi(listReviewsRoute, async (c) => {
    const viewer = await viewerOf(c);
    await (viewer === null
      ? allow(`comunidad:leer:ip:${clientIp(c)}`, COMUNIDAD_RATE_POLICIES.reviewReadPerIp)
      : allow(`comunidad:leer:perfil:${viewer}`, COMUNIDAD_RATE_POLICIES.reviewReadPerProfile));
    const { planId } = c.req.valid("param");
    const { filter, limit, cursor } = c.req.valid("query");
    const page = await listReviews(deps, viewer, planId, {
      filter,
      limit,
      ...(cursor === undefined ? {} : { cursor }),
    });
    return c.json(page, 200);
  });

  // Sesión y tope del cuerpo delante del handler: se corta antes de leerlo.
  app.openapi(
    { ...uploadReviewPhotoRoute, middleware: [...session, uploadBodyLimit(UPLOAD_MAX_BYTES)] },
    async (c) => {
      const { planId } = c.req.valid("param");
      const profileId = currentProfile(c).id;
      await allow(
        `comunidad:subir:${profileId}`,
        COMUNIDAD_RATE_POLICIES.reviewPhotoUploadPerProfile,
      );
      const form = c.req.valid("form");
      const read = (field: string, maxBytes: number) =>
        readUpload(c, { field, maxBytes, types: ["image/jpeg"], bodyMaxBytes: UPLOAD_MAX_BYTES });
      const result = await uploadReviewPhoto(deps, profileId, planId, {
        id: form.id,
        width: form.width,
        height: form.height,
        people: form.people,
        blurredFrom: form.blurredFrom,
        files: async () => ({
          image: (await read("image", PHOTO_MAX_BYTES)).bytes,
          thumb: (await read("thumb", THUMB_MAX_BYTES)).bytes,
        }),
      });
      return c.json(result, 201);
    },
  );

  app.openapi({ ...createReviewRoute, middleware: session }, async (c) => {
    const profileId = currentProfile(c).id;
    await allow(`comunidad:resenar:${profileId}`, COMUNIDAD_RATE_POLICIES.reviewCreatePerProfile);
    const { planId } = c.req.valid("param");
    return c.json(await createReview(deps, profileId, planId, c.req.valid("json")), 201);
  });

  app.openapi({ ...updateReviewRoute, middleware: session }, async (c) => {
    const profileId = currentProfile(c).id;
    await allow(`comunidad:editar:${profileId}`, COMUNIDAD_RATE_POLICIES.reviewEditPerProfile);
    const { reviewId } = c.req.valid("param");
    return c.json(await updateReview(deps, profileId, reviewId, c.req.valid("json")), 200);
  });

  app.openapi({ ...deleteReviewRoute, middleware: session }, async (c) => {
    await deleteReview(deps, currentProfile(c).id, c.req.valid("param").reviewId);
    return c.body(null, 204);
  });

  app.openapi(getReviewMediaRoute, async (c) => {
    const { reviewId, mediaId, variant } = c.req.valid("param");
    const file = await serveReviewMedia(deps, reviewId, mediaId, variant);
    return c.body(file.body, 200, {
      "Content-Type": file.contentType,
      "Content-Length": String(file.size),
      "Cache-Control": MEDIA_CACHE,
      ETag: `"${mediaId}-${variant}"`,
      // El tipo ya está comprobado al guardarlo: el cliente no debe adivinar otro.
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
    });
  });

  app.openapi({ ...createReportRoute, middleware: session }, async (c) => {
    const profileId = currentProfile(c).id;
    await allow(`comunidad:denunciar:${profileId}`, COMUNIDAD_RATE_POLICIES.reportCreatePerProfile);
    const { report, created } = await createReport(moderation, profileId, c.req.valid("json"));
    return created ? c.json(report, 201) : c.json(report, 200);
  });

  app.openapi({ ...moderationQueueRoute, middleware: session }, async (c) => {
    const { cursor } = c.req.valid("query");
    const queue = await moderationQueue(
      moderation,
      currentProfile(c).id,
      cursor === undefined ? {} : { cursor },
    );
    return c.json(queue, 200);
  });

  app.openapi({ ...moderateRoute, middleware: session }, async (c) => {
    const { targetKey } = c.req.valid("param");
    await moderate(moderation, currentProfile(c).id, targetKey, c.req.valid("json"));
    return c.body(null, 204);
  });

  app.openapi({ ...createStopNoticeRoute, middleware: session }, async (c) => {
    const profileId = currentProfile(c).id;
    await allow(
      `comunidad:avisar:${profileId}`,
      COMUNIDAD_RATE_POLICIES.stopNoticeCreatePerProfile,
    );
    const { planId, stopId } = c.req.valid("param");
    const notice = await createStopNotice(
      moderation,
      profileId,
      planId,
      stopId,
      c.req.valid("json"),
    );
    return c.json(notice, 201);
  });

  app.openapi(listHiddenCreatorsRoute, async (c) =>
    c.json({ creators: await listHiddenCreators(deps, currentProfile(c).id) }, 200),
  );

  app.openapi(hideCreatorRoute, async (c) => {
    await hideCreator(deps, currentProfile(c).id, c.req.valid("param").profileId);
    return c.body(null, 204);
  });

  app.openapi(unhideCreatorRoute, async (c) => {
    await unhideCreator(deps, currentProfile(c).id, c.req.valid("param").profileId);
    return c.body(null, 204);
  });
}
