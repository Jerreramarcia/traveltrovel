import { getPlanMediaRoute, getPlanRoute, listPlansRoute } from "@app/contracts";
import { DomainError } from "@app/shared";
import type { OpenAPIHono } from "@hono/zod-openapi";
import type { Context } from "hono";
import { optionalUser, verify } from "../../../platform/auth-middleware.js";
import type { RateLimiter } from "../../../platform/rate-limit.js";
import { ensureProfile, type EnsureProfileDeps } from "../../perfil/index.js";
import type { AuthProvider } from "../../identidad/index.js";
import {
  getPublicPlan,
  getPublicPlanMedia,
  listPublicPlans,
  type PublicPlanDeps,
} from "../application/public-use-cases.js";

/**
 * Límites de `planes`; todos caben en los bindings de `RATE_LIMIT_BINDINGS`: 30 por 60 s ya existe.
 * - `publicReadPerIp`: lista, búsqueda y ficha sin sesión, por IP. Los ficheros no cuentan: una
 *   ficha pide decenas de miniaturas de golpe y llevan caché de un año.
 * - `publicReadPerProfile`: lo mismo con sesión, por perfil (varias personas pueden compartir IP
 *   tras el router del operador).
 */
export const PLANES_RATE_POLICIES = {
  publicReadPerIp: { limit: 30, windowSeconds: 60 },
  publicReadPerProfile: { limit: 30, windowSeconds: 60 },
} as const;

export type PlanesPublicRoutesDeps = PublicPlanDeps & {
  rateLimiter: RateLimiter;
  auth: AuthProvider;
  profileDeps: EnsureProfileDeps;
};

const clientIp = (c: Context) => c.req.header("cf-connecting-ip") ?? "unknown";

// Una hora y sin `immutable`: una foto que la moderación quita de un plan (o la de una cuenta
// borrada) no se queda un año en las cachés del móvil ni en las intermedias.
const PUBLIC_CACHE = "public, max-age=3600";
const PRIVATE_CACHE = "private, max-age=3600";

/** Lectura pública de planes: se abre sin sesión; con una válida se conoce quién mira. */
export function registerPlanesPublicRoutes(app: OpenAPIHono, deps: PlanesPublicRoutesDeps): void {
  const verifier = verify(deps.auth);

  /** El perfil de quien mira, o `null` sin sesión válida o con la cuenta borrada. */
  const viewerOf = async (c: Context): Promise<string | null> => {
    const user = await optionalUser(verifier, c);
    if (!user) return null;
    const profile = await ensureProfile(deps.profileDeps, user.authId, { name: "" });
    return profile.deletedAt ? null : profile.id;
  };

  /** Con sesión cuenta por perfil; sin ella, por IP. */
  const limitReads = async (viewer: string | null, c: Context) => {
    const { limit, windowSeconds } =
      PLANES_RATE_POLICIES[viewer === null ? "publicReadPerIp" : "publicReadPerProfile"];
    const key = viewer === null ? `planes:leer:ip:${clientIp(c)}` : `planes:leer:perfil:${viewer}`;
    const { allowed } = await deps.rateLimiter.hit(key, limit, windowSeconds);
    if (!allowed) throw new DomainError("RATE_LIMITED", "Demasiadas peticiones", 429);
  };

  app.openapi(listPlansRoute, async (c) => {
    const viewer = await viewerOf(c);
    await limitReads(viewer, c);
    const query = c.req.valid("query");
    // Con sesión, sin los creadores que ha ocultado quien mira (`comunidad`, por el puerto).
    const page = await listPublicPlans(
      deps,
      {
        ...(query.q === undefined ? {} : { q: query.q }),
        ...(query.categoria === undefined ? {} : { categoria: query.categoria }),
        ...(query.duracion === undefined ? {} : { duracion: query.duracion }),
        ...(query.destacados === undefined ? {} : { destacados: query.destacados }),
        ...(query.order === undefined ? {} : { order: query.order }),
        ...(query.verified === undefined ? {} : { verified: query.verified }),
        ...(query.minRating === undefined ? {} : { minRating: query.minRating }),
        ...(query.cursor === undefined ? {} : { cursor: query.cursor }),
        limit: query.limit,
      },
      viewer,
    );
    return c.json(page, 200);
  });

  app.openapi(getPlanRoute, async (c) => {
    const viewer = await viewerOf(c);
    await limitReads(viewer, c);
    const { planId } = c.req.valid("param");
    return c.json(await getPublicPlan(deps, viewer, planId), 200);
  });

  app.openapi(getPlanMediaRoute, async (c) => {
    const { planId, mediaId, variant } = c.req.valid("param");
    const served = await getPublicPlanMedia(
      deps,
      // Solo si el plan está oculto hace falta saber quién pide.
      () => viewerOf(c),
      planId,
      mediaId,
      variant,
      c.req.header("range"),
    );
    const { file } = served;
    if (file.kind === "unsatisfiable") {
      return c.json({ error: { code: "INVALID_REQUEST", message: "Rango no satisfacible" } }, 416, {
        "Content-Range": `bytes */${String(file.size)}`,
      });
    }
    const headers: Record<string, string> = {
      "Content-Type": file.contentType,
      "Content-Length": String(file.range?.length ?? file.size),
      "Cache-Control": served.publicCache ? PUBLIC_CACHE : PRIVATE_CACHE,
      ETag: `"${mediaId}-${variant}"`,
      // El tipo ya está comprobado al guardarlo: el cliente no debe adivinar otro.
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
      ...(served.kind === "video" && variant === "video" ? { "Accept-Ranges": "bytes" } : {}),
    };
    if (!file.range) return c.body(file.body, 200, headers);
    const { offset, length } = file.range;
    return c.body(file.body, 206, {
      ...headers,
      "Content-Range": `bytes ${String(offset)}-${String(offset + length - 1)}/${String(file.size)}`,
    });
  });
}
