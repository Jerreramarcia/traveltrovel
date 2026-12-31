import {
  deleteMyAccountRoute,
  getMyDataRoute,
  getCreatorRoute,
  getMyProfileRoute,
  getPublicProfileRoute,
  patchMyProfileRoute,
  type Profile as ProfileResponse,
} from "@app/contracts";
import type { OpenAPIHono } from "@hono/zod-openapi";
import type { Context } from "hono";
import { DomainError } from "@app/shared";
import type { DataExportRegistry } from "../../../platform/data-export.js";
import {
  authenticatedUser,
  optionalUser,
  requireAuth,
  verify,
} from "../../../platform/auth-middleware.js";
import type { RateLimiter } from "../../../platform/rate-limit.js";
import type { EventBus } from "../../../platform/events.js";
import type { Logger } from "../../../platform/observability.js";
import { toDomainError, type AccountRegistered, type AuthProvider } from "../../identidad/index.js";
import { deleteAccount } from "../application/delete-account.js";
import { exportData, registerProfileExport } from "../application/export-data.js";
import { ensureProfile, type EnsureProfileDeps } from "../application/ensure-profile.js";
import { getCreatorPage, type CreatorPageDeps } from "../application/creator-page.js";
import { updateProfile } from "../application/profile-use-cases.js";
import type { ProfileRepository } from "../application/profile-repository.js";
import type { Profile } from "../domain/profile.js";
import { currentProfile, requireProfile } from "./require-profile.js";

export type PerfilRoutesDeps = {
  repo: ProfileRepository;
  auth: AuthProvider;
  events: EventBus;
  logger: Logger;
  /** Secciones de la descarga de datos: `perfil` registra la suya y junta todas. */
  dataExport: DataExportRegistry;
  /** Reloj inyectable para los tests; por defecto, la hora real. */
  now?: () => number;
};

function toResponse(profile: Profile, email: string): ProfileResponse {
  return {
    id: profile.id,
    username: profile.username,
    name: profile.name,
    email,
    bio: profile.bio,
    city: profile.city,
    language: profile.language,
    currency: profile.currency,
    onboardingCompleted: profile.onboardingCompletedAt !== null,
    preferences: profile.preferences,
    createdAt: profile.createdAt.toISOString(),
  };
}

export function registerPerfilRoutes(app: OpenAPIHono, deps: PerfilRoutesDeps): void {
  const clock = deps.now;
  const now = clock ? () => new Date(clock()) : () => new Date();
  const profileDeps: EnsureProfileDeps = { repo: deps.repo, now };
  const updateDeps = { ...profileDeps, events: deps.events };

  // El perfil nace con la cuenta. Si esto falla no se rompe el registro (la identidad ya existe y
  // el bus propaga los errores): `requireProfile` lo creará en la primera petición autenticada.
  deps.events.subscribe<AccountRegistered>("identidad.AccountRegistered", async (event) => {
    try {
      await ensureProfile(profileDeps, event.authId, { name: event.name });
    } catch (error) {
      deps.logger.error("ensureProfile failed after AccountRegistered", {
        name: error instanceof Error ? error.name : typeof error,
      });
    }
  });

  registerProfileExport(deps.dataExport, { repo: deps.repo });

  // `/yo/*` casa también con `/yo`; las rutas de `/yo/…` de otras tareas heredan el perfil.
  app.use("/v1/perfil/yo/*", requireAuth(verify(deps.auth)), requireProfile(profileDeps));

  app.openapi(getMyProfileRoute, (c) =>
    c.json(toResponse(currentProfile(c), authenticatedUser(c).email), 200),
  );

  app.openapi(patchMyProfileRoute, async (c) => {
    const result = await updateProfile(updateDeps, currentProfile(c), c.req.valid("json"));
    if (!result.ok) {
      if (result.error === "username_taken") {
        throw new DomainError("USERNAME_TAKEN", "Ese usuario ya está cogido", 409);
      }
      // El perfil se acaba de leer: que no esté es una carrera con un borrado.
      throw new DomainError("UNAUTHENTICATED", "No autenticado", 401);
    }
    return c.json(toResponse(result.value, authenticatedUser(c).email), 200);
  });

  app.openapi(getMyDataRoute, async (c) => {
    const profile = currentProfile(c);
    const user = authenticatedUser(c);
    const result = await exportData(
      {
        registry: deps.dataExport,
        now,
        // El correo sale del token que verificó el proveedor; los métodos, del proveedor.
        getAccount: async (authId) => {
          const methods = await deps.auth.listLoginMethods(authId);
          return methods.ok
            ? { ok: true, value: { email: user.email, loginMethods: methods.value } }
            : methods;
        },
      },
      { profileId: profile.id, authId: user.authId },
    );
    if (!result.ok) throw toDomainError(result.error);
    return c.json(result.value, 200);
  });

  app.openapi(deleteMyAccountRoute, async (c) => {
    const result = await deleteAccount(
      {
        repo: deps.repo,
        events: deps.events,
        logger: deps.logger,
        now,
        deleteIdentity: (authId) => deps.auth.deleteIdentity(authId),
      },
      {
        profileId: currentProfile(c).id,
        authId: authenticatedUser(c).authId,
        confirmation: c.req.valid("json").confirmation,
      },
    );
    if (!result.ok) {
      const failure = result.error;
      if (failure.kind === "identity") throw toDomainError(failure.error);
      if (failure.kind === "invalid_confirmation") {
        throw new DomainError("INVALID_REQUEST", "Confirmación inválida", 400);
      }
      // Otro borrado se nos adelantó: para esta petición la cuenta ya no existe.
      throw new DomainError("UNAUTHENTICATED", "No autenticado", 401);
    }
    return c.body(null, 204);
  });
}

/**
 * Límites de la página del creador (se abre sin sesión): 30 por 60 s, como la lectura pública de
 * `planes`; sin sesión, por IP, y con ella, por perfil.
 */
export const PERFIL_RATE_POLICIES = {
  creatorReadPerIp: { limit: 30, windowSeconds: 60 },
  creatorReadPerProfile: { limit: 30, windowSeconds: 60 },
} as const;

export type CreatorRoutesDeps = Omit<CreatorPageDeps, "repo"> & {
  repo: ProfileRepository;
  auth: AuthProvider;
  rateLimiter: RateLimiter;
  /** Reloj inyectable para los tests; por defecto, la hora real. */
  now?: () => number;
};

const clientIp = (c: Context) => c.req.header("cf-connecting-ip") ?? "unknown";

/**
 * La página del creador, por `@usuario` y por id (spec 6b §2.3). Va aparte de
 * `registerPerfilRoutes` porque sus puertos (`planes`, `guardados`, `comunidad`) se componen
 * después en `app.ts`. Se abre sin sesión; con una válida, `hiddenByMe` dice si quien mira lo ocultó.
 */
export function registerCreatorRoutes(app: OpenAPIHono, deps: CreatorRoutesDeps): void {
  const verifier = verify(deps.auth);
  const clock = deps.now;
  const profileDeps: EnsureProfileDeps = {
    repo: deps.repo,
    ...(clock ? { now: () => new Date(clock()) } : {}),
  };

  /** El perfil de quien mira, o `null` sin sesión válida o con la cuenta borrada. */
  const viewerOf = async (c: Context): Promise<string | null> => {
    const user = await optionalUser(verifier, c);
    if (!user) return null;
    const profile = await ensureProfile(profileDeps, user.authId, { name: "" });
    return profile.deletedAt ? null : profile.id;
  };

  const limitReads = async (viewer: string | null, c: Context) => {
    const { limit, windowSeconds } =
      PERFIL_RATE_POLICIES[viewer === null ? "creatorReadPerIp" : "creatorReadPerProfile"];
    const key = viewer === null ? `perfil:leer:ip:${clientIp(c)}` : `perfil:leer:perfil:${viewer}`;
    const { allowed } = await deps.rateLimiter.hit(key, limit, windowSeconds);
    if (!allowed) throw new DomainError("RATE_LIMITED", "Demasiadas peticiones", 429);
  };

  // Después de `/yo` (registrado antes): `yo` no es un usuario válido, pero así el orden no importa.
  app.openapi(getPublicProfileRoute, async (c) => {
    const viewer = await viewerOf(c);
    await limitReads(viewer, c);
    const page = await getCreatorPage(deps, { username: c.req.valid("param").username }, viewer);
    if (!page) throw new DomainError("NOT_FOUND", "No encontrado", 404);
    return c.json(page, 200);
  });

  app.openapi(getCreatorRoute, async (c) => {
    const viewer = await viewerOf(c);
    await limitReads(viewer, c);
    const page = await getCreatorPage(deps, { profileId: c.req.valid("param").profileId }, viewer);
    if (!page) throw new DomainError("NOT_FOUND", "No encontrado", 404);
    return c.json(page, 200);
  });
}
