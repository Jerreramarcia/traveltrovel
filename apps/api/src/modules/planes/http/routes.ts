import {
  createPlanRoute,
  deletePlanRoute,
  getDraftBudgetRoute,
  getDraftRoute,
  hidePlanRoute,
  listMyPlansRoute,
  newPlanVersionRoute,
  PHOTO_MAX_BYTES,
  putDraftRoute,
  reloadDraftRoute,
  showPlanRoute,
  submitPlanRoute,
  THUMB_MAX_BYTES,
  uploadDraftPhotoRoute,
} from "@app/contracts";
import { DomainError } from "@app/shared";
import type { OpenAPIHono } from "@hono/zod-openapi";
import { requireAuth, verify } from "../../../platform/auth-middleware.js";
import type { EventBus } from "../../../platform/events.js";
import type { RateLimiter } from "../../../platform/rate-limit.js";
import { readUpload, uploadBodyLimit } from "../../../platform/upload.js";
import type { AuthProvider } from "../../identidad/index.js";
import { currentProfile, requireProfile, type EnsureProfileDeps } from "../../perfil/index.js";
import {
  createDraft,
  deleteNeverPublished,
  getDraft,
  hidePlan,
  listMyPlans,
  reloadDraft,
  saveDraft,
  suggestedBudget,
  showPlan,
  startNewVersion,
  submitDraft,
  uploadDraftPhoto,
  type DraftDeps,
} from "../application/draft-use-cases.js";

export type PlanesDraftRoutesDeps = DraftDeps & {
  events: EventBus;
  rateLimiter: RateLimiter;
  auth: AuthProvider;
  profileDeps: EnsureProfileDeps;
};

/** La foto grande y la miniatura van en la misma petición. */
const UPLOAD_MAX_BYTES = PHOTO_MAX_BYTES + THUMB_MAX_BYTES;

/**
 * Mi espacio de planes: borradores, enviar a revisión, versiones nuevas, ocultar y borrar. Todo
 * pide sesión y perfil; el acceso (solo el autor) lo decide cada caso de uso.
 */
export function registerPlanesDraftRoutes(app: OpenAPIHono, deps: PlanesDraftRoutesDeps): void {
  const auth = requireAuth(verify(deps.auth));
  const profile = requireProfile(deps.profileDeps);
  app.use("/v1/mis-planes", auth, profile);
  app.use("/v1/mis-planes/*", auth, profile);

  app.openapi(listMyPlansRoute, async (c) => {
    return c.json({ plans: await listMyPlans(deps, currentProfile(c).id) }, 200);
  });

  app.openapi(createPlanRoute, async (c) => {
    const { tripId } = c.req.valid("json");
    return c.json(await createDraft(deps, currentProfile(c).id, tripId), 201);
  });

  app.openapi(getDraftRoute, async (c) => {
    const { planId } = c.req.valid("param");
    return c.json(await getDraft(deps, currentProfile(c).id, planId), 200);
  });

  app.openapi(getDraftBudgetRoute, async (c) => {
    const { planId } = c.req.valid("param");
    const perPersonPerDayEur = await suggestedBudget(deps, currentProfile(c).id, planId);
    return c.json({ perPersonPerDayEur }, 200);
  });

  app.openapi(putDraftRoute, async (c) => {
    const { planId } = c.req.valid("param");
    const ifMatch = c.req.valid("header")["if-match"];
    return c.json(
      await saveDraft(deps, currentProfile(c).id, planId, c.req.valid("json"), ifMatch),
      200,
    );
  });

  app.openapi(reloadDraftRoute, async (c) => {
    const { planId } = c.req.valid("param");
    return c.json(await reloadDraft(deps, currentProfile(c).id, planId), 200);
  });

  // El tope del cuerpo va delante de todo: se corta antes de leerlo.
  app.openapi(
    { ...uploadDraftPhotoRoute, middleware: [uploadBodyLimit(UPLOAD_MAX_BYTES)] },
    async (c) => {
      const { planId } = c.req.valid("param");
      const profileId = currentProfile(c).id;
      // El mismo cupo de subidas que las fotos y los vídeos del viaje (`medios`).
      const { allowed } = await deps.rateLimiter.hit(`medios:subir:${profileId}`, 30, 60);
      if (!allowed) throw new DomainError("RATE_LIMITED", "Demasiadas peticiones", 429);
      const form = c.req.valid("form");
      const read = (field: string, maxBytes: number) =>
        readUpload(c, {
          field,
          maxBytes,
          types: ["image/jpeg"],
          bodyMaxBytes: UPLOAD_MAX_BYTES,
        });
      const result = await uploadDraftPhoto(deps, profileId, planId, {
        id: form.id,
        stopId: form.stopId,
        width: form.width,
        height: form.height,
        blurredFrom: form.blurredFrom,
        files: async () => ({
          image: (await read("image", PHOTO_MAX_BYTES)).bytes,
          thumb: (await read("thumb", THUMB_MAX_BYTES)).bytes,
        }),
      });
      return c.json(result, 201);
    },
  );

  app.openapi(submitPlanRoute, async (c) => {
    const { planId } = c.req.valid("param");
    const input = c.req.valid("json");
    return c.json(await submitDraft(deps, currentProfile(c).id, planId, input), 200);
  });

  app.openapi(newPlanVersionRoute, async (c) => {
    const { planId } = c.req.valid("param");
    return c.json(await startNewVersion(deps, currentProfile(c).id, planId), 201);
  });

  app.openapi(hidePlanRoute, async (c) => {
    const { planId } = c.req.valid("param");
    return c.json(await hidePlan(deps, currentProfile(c).id, planId), 200);
  });

  app.openapi(showPlanRoute, async (c) => {
    const { planId } = c.req.valid("param");
    return c.json(await showPlan(deps, currentProfile(c).id, planId), 200);
  });

  app.openapi(deletePlanRoute, async (c) => {
    const { planId } = c.req.valid("param");
    await deleteNeverPublished(deps, currentProfile(c).id, planId);
    return c.body(null, 204);
  });
}
