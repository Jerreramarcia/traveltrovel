import { acceptLegalRoute, legalDocumentsRoute } from "@app/contracts";
import type { OpenAPIHono } from "@hono/zod-openapi";
import { DomainError } from "@app/shared";
import type { DataExportRegistry } from "../../../platform/data-export.js";
import { requireAuth, type AuthenticatedUser } from "../../../platform/auth-middleware.js";
import type { EventBus } from "../../../platform/events.js";
import type { Logger } from "../../../platform/observability.js";
import type { AccountRegistered, AuthProvider } from "../../identidad/index.js";
import { currentProfile, requireProfile, type EnsureProfileDeps } from "../../perfil/index.js";
import type { AcceptanceRepository } from "../application/acceptance-repository.js";
import {
  acceptDocuments,
  listAcceptances,
  type ResolveProfileId,
} from "../application/legal-use-cases.js";
import { CURRENT_DOCUMENTS, parseDocumentKey } from "../domain/legal-documents.js";

export type LegalRoutesDeps = {
  repo: AcceptanceRepository;
  auth: AuthProvider;
  events: EventBus;
  logger: Logger;
  /** Aquí registra legal su sección de la descarga de datos. */
  dataExport: DataExportRegistry;
  /** Puerto: `app.ts` lo cablea con el resolvedor de `perfil`; este módulo no lo importa. */
  resolveProfileId: ResolveProfileId;
  /** Para `requireProfile` en la ruta privada. */
  profileDeps: EnsureProfileDeps;
  /** Reloj inyectable para los tests; por defecto, la hora real. */
  now?: () => number;
};

export function registerLegalRoutes(app: OpenAPIHono, deps: LegalRoutesDeps): void {
  const clock = deps.now;
  const now = clock ? () => new Date(clock()) : () => new Date();
  const legalDeps = { repo: deps.repo, now };

  // Si falla no se rompe el registro (la identidad ya existe): se registra solo el nombre del
  // error, nunca el mensaje ni el correo. La persona podrá aceptar de nuevo con `/v1/legal/aceptar`.
  deps.events.subscribe<AccountRegistered>("identidad.AccountRegistered", async (event) => {
    try {
      // Solo documentos vigentes; sin ninguno (registro con Google) no se toca nada.
      const keys = event.acceptedDocuments.filter((key) => parseDocumentKey(key));
      if (keys.length === 0) return;
      const profileId = await deps.resolveProfileId(event.authId);
      await acceptDocuments(legalDeps, profileId, keys);
    } catch (error) {
      deps.logger.error("recording acceptances failed after AccountRegistered", {
        name: error instanceof Error ? error.name : typeof error,
      });
    }
  });

  // Las aceptaciones se descargan con el resto de datos; al borrar la cuenta se conservan.
  deps.dataExport.register("legal", async ({ profileId }) => ({
    acceptances: (await listAcceptances(legalDeps, profileId)).map((a) => ({
      document: a.document,
      version: a.version,
      acceptedAt: a.acceptedAt.toISOString(),
    })),
  }));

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
  app.use("/v1/legal/aceptar", requireAuth(verify), requireProfile(deps.profileDeps));

  app.openapi(legalDocumentsRoute, (c) =>
    c.json(
      { documents: CURRENT_DOCUMENTS.map(({ id, version, title }) => ({ id, version, title })) },
      200,
    ),
  );

  app.openapi(acceptLegalRoute, async (c) => {
    const result = await acceptDocuments(
      legalDeps,
      currentProfile(c).id,
      c.req.valid("json").documents,
    );
    if (!result.ok) {
      throw new DomainError("INVALID_REQUEST", "Documento desconocido o no vigente", 400);
    }
    return c.body(null, 204);
  });
}
