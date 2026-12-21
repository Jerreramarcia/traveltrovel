import {
  resolvePlaceLinkRoute,
  reversePlaceRoute,
  searchPlacesRoute,
  travelBetweenRoute,
} from "@app/contracts";
import { DomainError } from "@app/shared";
import type { OpenAPIHono } from "@hono/zod-openapi";
import { currentProfile, requireProfile, type EnsureProfileDeps } from "../../perfil/index.js";
import { requireAuth, type AuthenticatedUser } from "../../../platform/auth-middleware.js";
import type { RateLimiter } from "../../../platform/rate-limit.js";
import type { AuthProvider } from "../../identidad/index.js";
import { placeAtPoint, type Place } from "../domain/place.js";
import {
  PlacesUnavailableError,
  type Geocoding,
  type MapLinkResolver,
  type TravelTimeEstimator,
} from "../application/ports.js";

/**
 * Búsquedas por persona: `buscar`, `inverso` y `enlace` comparten el cupo, porque las tres
 * acaban en el geocodificador (uso justo). Debe escalar (`scaledLimit`) a un binding de `RATE_LIMIT_BINDINGS`.
 */
export const LUGARES_RATE_POLICIES = {
  placesPerProfile: { limit: 30, windowSeconds: 60 },
} as const;

export type LugaresRoutesDeps = {
  geocoding: Geocoding;
  links: MapLinkResolver;
  estimator: TravelTimeEstimator;
  rateLimiter: RateLimiter;
  /** Para `requireAuth`: verifica el token de acceso. */
  auth: AuthProvider;
  /** Para `requireProfile`: la clave del límite es el perfil. */
  profileDeps: EnsureProfileDeps;
};

/** El proveedor falla: error propio (503), nunca un 500, y sin el motivo. */
async function guarded<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof PlacesUnavailableError) {
      throw new DomainError("PLACES_UNAVAILABLE", "No se pueden buscar sitios ahora", 503);
    }
    throw error;
  }
}

export function registerLugaresRoutes(app: OpenAPIHono, deps: LugaresRoutesDeps): void {
  const verify = async (token: string): Promise<AuthenticatedUser | null> => {
    const result = await deps.auth.verifyAccessToken(token);
    return result.ok
      ? {
          authId: result.value.authId,
          email: result.value.email,
          emailVerified: result.value.emailVerified,
        }
      : null;
  };
  app.use("/v1/lugares/*", requireAuth(verify), requireProfile(deps.profileDeps));

  async function allowSearch(profileId: string): Promise<void> {
    const { limit, windowSeconds } = LUGARES_RATE_POLICIES.placesPerProfile;
    const { allowed } = await deps.rateLimiter.hit(`lugares:${profileId}`, limit, windowSeconds);
    if (!allowed) throw new DomainError("RATE_LIMITED", "Demasiadas peticiones", 429);
  }

  app.openapi(searchPlacesRoute, async (c) => {
    await allowSearch(currentProfile(c).id);
    const { q, lat, lng, limit } = c.req.valid("query");
    const near = lat !== undefined && lng !== undefined ? { lat, lng } : undefined;
    const places = await guarded(() => deps.geocoding.search(q, { limit, ...(near && { near }) }));
    return c.json({ places }, 200);
  });

  app.openapi(reversePlaceRoute, async (c) => {
    await allowSearch(currentProfile(c).id);
    const { lat, lng } = c.req.valid("json");
    // «Elegir en el mapa» es el respaldo de la búsqueda (spec §7.3): si el proveedor no está o no
    // conoce el punto, el sitio se nombra con sus coordenadas, como al pegar un enlace.
    let named: Place | null = null;
    try {
      named = await deps.geocoding.reverse({ lat, lng });
    } catch (error) {
      if (!(error instanceof PlacesUnavailableError)) throw error;
    }
    return c.json(
      {
        place: named
          ? { ...named, source: "map" as const }
          : placeAtPoint({ lat, lng }, "map", null),
      },
      200,
    );
  });

  app.openapi(resolvePlaceLinkRoute, async (c) => {
    await allowSearch(currentProfile(c).id);
    const { text } = c.req.valid("json");
    const place = await guarded(() => deps.links.resolve(text));
    if (!place) {
      throw new DomainError("PLACE_LINK_UNRECOGNIZED", "No reconocemos ese enlace", 400);
    }
    return c.json({ place }, 200);
  });

  // Sin límite y sin registro: lleva la ubicación de la persona, que se usa y se olvida.
  app.openapi(travelBetweenRoute, async (c) => {
    const { fromLat, fromLng, toLat, toLng } = c.req.valid("json");
    const travel = await deps.estimator.estimate(
      { lat: fromLat, lng: fromLng },
      { lat: toLat, lng: toLng },
    );
    // El contrato da la distancia en metros enteros; el estimador la calcula con decimales.
    return c.json({ ...travel, distanceMeters: Math.round(travel.distanceMeters) }, 200);
  });
}
