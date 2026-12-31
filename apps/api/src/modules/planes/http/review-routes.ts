import {
  type ApprovePlanInput,
  approvePlanRoute,
  featurePlanRoute,
  getReviewPlanRoute,
  listReviewPlansRoute,
  rejectPlanRoute,
} from "@app/contracts";
import type { OpenAPIHono } from "@hono/zod-openapi";
import { requireAuth, verify } from "../../../platform/auth-middleware.js";
import type { AuthProvider } from "../../identidad/index.js";
import { currentProfile, requireProfile, type EnsureProfileDeps } from "../../perfil/index.js";
import {
  approve,
  getForReview,
  listReviewQueue,
  reject,
  setFeatured,
  type ReviewDeps,
} from "../application/review-use-cases.js";

export type PlanesReviewRoutesDeps = ReviewDeps & {
  auth: AuthProvider;
  profileDeps: EnsureProfileDeps;
};

/**
 * Revisión de planes: solo las cuentas revisoras (`planes.reviewers`); a cualquier otra persona
 * cada ruta le da 404, como si no existiera. El acceso lo decide cada caso de uso.
 */
export function registerPlanesReviewRoutes(app: OpenAPIHono, deps: PlanesReviewRoutesDeps): void {
  const auth = requireAuth(verify(deps.auth));
  const profile = requireProfile(deps.profileDeps);
  app.use("/v1/revision/*", auth, profile);

  app.openapi(listReviewPlansRoute, async (c) => {
    return c.json({ plans: await listReviewQueue(deps, currentProfile(c).id) }, 200);
  });

  app.openapi(getReviewPlanRoute, async (c) => {
    const { planId } = c.req.valid("param");
    return c.json(await getForReview(deps, currentProfile(c).id, planId), 200);
  });

  app.openapi(approvePlanRoute, async (c) => {
    const { planId } = c.req.valid("param");
    // El cuerpo es opcional: sin él (sin Content-Type JSON) no se valida nada y no hay insignia.
    const body = c.req.header("content-type")?.includes("json")
      ? (c.req.valid("json" as never) as ApprovePlanInput | undefined)
      : undefined;
    return c.json(await approve(deps, currentProfile(c).id, planId, body ?? {}), 200);
  });

  app.openapi(rejectPlanRoute, async (c) => {
    const { planId } = c.req.valid("param");
    return c.json(await reject(deps, currentProfile(c).id, planId, c.req.valid("json")), 200);
  });

  app.openapi(featurePlanRoute, async (c) => {
    const { planId } = c.req.valid("param");
    const { featured } = c.req.valid("json");
    return c.json(await setFeatured(deps, currentProfile(c).id, planId, featured), 200);
  });
}
