import {
  deleteMyAccountRoute,
  getMyDataRoute,
  getMyProfileRoute,
  getPublicProfileRoute,
  patchMyProfileRoute,
  type Profile as ProfileResponse,
} from "@app/contracts";
import type { OpenAPIHono } from "@hono/zod-openapi";
import { DomainError } from "@app/shared";
import type { DataExportRegistry } from "../../../platform/data-export.js";
import {
  authenticatedUser,
  requireAuth,
  type AuthenticatedUser,
} from "../../../platform/auth-middleware.js";
import type { EventBus } from "../../../platform/events.js";
import type { Logger } from "../../../platform/observability.js";
import { toDomainError, type AccountRegistered, type AuthProvider } from "../../identidad/index.js";
import { deleteAccount } from "../application/delete-account.js";
import { exportData, registerProfileExport } from "../application/export-data.js";
import { ensureProfile, type EnsureProfileDeps } from "../application/ensure-profile.js";
import { getPublicProfile, updateProfile } from "../application/profile-use-cases.js";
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
  // `/yo/*` casa también con `/yo`; las rutas de `/yo/…` de otras tareas heredan el perfil.
  app.use("/v1/perfil/yo/*", requireAuth(verify), requireProfile(profileDeps));

  app.openapi(getMyProfileRoute, (c) =>
    c.json(toResponse(currentProfile(c), authenticatedUser(c).email), 200),
  );

  app.openapi(patchMyProfileRoute, async (c) => {
    const result = await updateProfile(profileDeps, currentProfile(c), c.req.valid("json"));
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

  // Después de `/yo`: `yo` no es un usuario válido, pero así el orden tampoco importa.
  app.openapi(getPublicProfileRoute, async (c) => {
    const profile = await getPublicProfile(profileDeps, c.req.valid("param").username);
    if (!profile) throw new DomainError("NOT_FOUND", "No encontrado", 404);
    return c.json(profile, 200);
  });
}
