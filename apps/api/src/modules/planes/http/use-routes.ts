import { addStopToMyDayRoute, usePlanOptionsRoute, usePlanRoute } from "@app/contracts";
import type { OpenAPIHono } from "@hono/zod-openapi";
import { requireAuth, verify } from "../../../platform/auth-middleware.js";
import type { AuthProvider } from "../../identidad/index.js";
import { currentProfile, requireProfile, type EnsureProfileDeps } from "../../perfil/index.js";
import {
  addStopToMyDay,
  useOptions,
  usePlanOnce,
  type UsePlanDeps,
} from "../application/use-plan.js";

export type PlanesUseRoutesDeps = UsePlanDeps & {
  auth: AuthProvider;
  profileDeps: EnsureProfileDeps;
};

/**
 * Usar un plan en un viaje. Cuelgan de `/v1/planes/...` (lectura pública), pero estas tres rutas
 * piden sesión y perfil; el rol en el viaje lo decide el caso de uso.
 */
export function registerPlanesUseRoutes(app: OpenAPIHono, deps: PlanesUseRoutesDeps): void {
  const auth = requireAuth(verify(deps.auth));
  const profile = requireProfile(deps.profileDeps);
  app.use("/v1/planes/:planId/usar", auth, profile);
  app.use("/v1/planes/:planId/usar/opciones", auth, profile);
  app.use("/v1/planes/:planId/paradas/:stopId/a-mi-dia", auth, profile);

  app.openapi(usePlanOptionsRoute, async (c) => {
    const { planId } = c.req.valid("param");
    return c.json(await useOptions(deps, currentProfile(c).id, planId), 200);
  });

  app.openapi(usePlanRoute, async (c) => {
    const { planId } = c.req.valid("param");
    const key = c.req.valid("header")["idempotency-key"];
    const input = c.req.valid("json");
    return c.json(await usePlanOnce(deps, currentProfile(c).id, planId, input, key), 201);
  });

  app.openapi(addStopToMyDayRoute, async (c) => {
    const { planId, stopId } = c.req.valid("param");
    await addStopToMyDay(deps, currentProfile(c).id, planId, stopId, c.req.valid("json"));
    return c.body(null, 201);
  });
}
