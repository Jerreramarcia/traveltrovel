import {
  addListItemRoute,
  createSavedListRoute,
  deleteSavedListRoute,
  deleteSavedPlaceRoute,
  getSavedListRoute,
  listSavedListsRoute,
  listSavedPlacesRoute,
  listSavedPlansRoute,
  removeListItemRoute,
  savePlaceRoute,
  savePlanRoute,
  unsavePlanRoute,
  updateSavedListRoute,
} from "@app/contracts";
import type { DomainEvent } from "@app/shared";
import type { OpenAPIHono } from "@hono/zod-openapi";
import { requireAuth, verify } from "../../../platform/auth-middleware.js";
import type { DataExportRegistry } from "../../../platform/data-export.js";
import type { EventBus } from "../../../platform/events.js";
import type { Logger } from "../../../platform/observability.js";
import type { AuthProvider } from "../../identidad/index.js";
import { currentProfile, requireProfile, type EnsureProfileDeps } from "../../perfil/index.js";
import {
  addListItem,
  createList,
  deleteList,
  deleteSavedPlace,
  exportSaved,
  getList,
  listLists,
  listSavedPlaces,
  listSavedPlans,
  removeListItem,
  savePlace,
  savePlan,
  unsavePlan,
  updateList,
  type SavedUseCaseDeps,
} from "../application/use-cases.js";

/** Lo que `guardados` necesita de `identidad.AccountDeleted` (no importa `identidad`). */
export type AccountDeletedEvent = DomainEvent & {
  type: "identidad.AccountDeleted";
  profileId: string;
};
/** Lo que `guardados` necesita de `viajes.TripDeleted` (no importa `viajes`). */
export type TripDeletedEvent = DomainEvent & { type: "viajes.TripDeleted"; tripId: string };

export type GuardadosRoutesDeps = SavedUseCaseDeps & {
  auth: AuthProvider;
  profileDeps: EnsureProfileDeps;
  events: EventBus;
  /** Aquí registra `guardados` su sección de la descarga de datos. */
  dataExport: DataExportRegistry;
  /** Para los fallos de los suscriptores, que nunca se propagan. */
  logger: Pick<Logger, "error">;
};

/**
 * Rutas de `guardados`. Salir de un viaje (`grupo.MemberLeft`) no necesita suscriptor: el acceso
 * a una lista de grupo se comprueba con el grupo en cada petición, así que quien sale deja de
 * verla y no se borra nada.
 */
export function registerGuardadosRoutes(app: OpenAPIHono, deps: GuardadosRoutesDeps): void {
  const auth = requireAuth(verify(deps.auth));
  const profile = requireProfile(deps.profileDeps);
  app.use("/v1/guardados/*", auth, profile);

  deps.dataExport.register("guardados", ({ profileId }) => exportSaved(deps, profileId));

  // El bus es síncrono y un error convertiría en un 500 un borrado ya confirmado.
  const safely = <E extends AccountDeletedEvent | TripDeletedEvent>(
    type: E["type"],
    handle: (e: E) => Promise<void>,
  ) => {
    deps.events.subscribe<E>(type, async (event) => {
      try {
        await handle(event);
      } catch (error) {
        deps.logger.error(`guardados: ${type} handler failed`, {
          name: error instanceof Error ? error.name : typeof error,
        });
      }
    });
  };
  safely<AccountDeletedEvent>("identidad.AccountDeleted", (e) =>
    deps.repo.deleteProfile(e.profileId),
  );
  safely<TripDeletedEvent>("viajes.TripDeleted", (e) => deps.repo.convertTripLists(e.tripId));

  app.openapi(listSavedPlansRoute, async (c) =>
    c.json({ plans: await listSavedPlans(deps, currentProfile(c).id) }, 200),
  );

  app.openapi(savePlanRoute, async (c) => {
    await savePlan(deps, currentProfile(c).id, c.req.valid("param").planId);
    return c.body(null, 204);
  });

  app.openapi(unsavePlanRoute, async (c) => {
    await unsavePlan(deps, currentProfile(c).id, c.req.valid("param").planId);
    return c.body(null, 204);
  });

  app.openapi(listSavedPlacesRoute, async (c) =>
    c.json({ places: await listSavedPlaces(deps, currentProfile(c).id) }, 200),
  );

  app.openapi(savePlaceRoute, async (c) =>
    c.json(await savePlace(deps, currentProfile(c).id, c.req.valid("json")), 201),
  );

  app.openapi(deleteSavedPlaceRoute, async (c) => {
    await deleteSavedPlace(deps, currentProfile(c).id, c.req.valid("param").placeId);
    return c.body(null, 204);
  });

  app.openapi(listSavedListsRoute, async (c) =>
    c.json({ lists: await listLists(deps, currentProfile(c).id) }, 200),
  );

  app.openapi(createSavedListRoute, async (c) =>
    c.json(await createList(deps, currentProfile(c).id, c.req.valid("json")), 201),
  );

  app.openapi(getSavedListRoute, async (c) =>
    c.json(await getList(deps, currentProfile(c).id, c.req.valid("param").listId), 200),
  );

  app.openapi(updateSavedListRoute, async (c) =>
    c.json(
      await updateList(
        deps,
        currentProfile(c).id,
        c.req.valid("param").listId,
        c.req.valid("json"),
      ),
      200,
    ),
  );

  app.openapi(deleteSavedListRoute, async (c) => {
    await deleteList(deps, currentProfile(c).id, c.req.valid("param").listId);
    return c.body(null, 204);
  });

  app.openapi(addListItemRoute, async (c) =>
    c.json(
      await addListItem(
        deps,
        currentProfile(c).id,
        c.req.valid("param").listId,
        c.req.valid("json"),
      ),
      201,
    ),
  );

  app.openapi(removeListItemRoute, async (c) => {
    const { listId, itemId } = c.req.valid("param");
    await removeListItem(deps, currentProfile(c).id, listId, itemId);
    return c.body(null, 204);
  });
}
