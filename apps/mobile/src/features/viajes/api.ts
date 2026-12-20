import type { paths } from "@app/contracts/client";
import { getApiClient } from "../../lib/api";
import { guarded } from "../../lib/apiResult";

// Llamadas de viajes y de búsqueda de sitios. Ninguna lanza: devuelven `ApiResult`.
// Nunca se registra lo que viaja (viajes, destinos, textos buscados).

export type TripSummary =
  paths["/v1/viajes"]["get"]["responses"][200]["content"]["application/json"]["trips"][number];
export type Place = TripSummary["destination"];
export type TripCreate = NonNullable<
  paths["/v1/viajes"]["post"]["requestBody"]
>["content"]["application/json"];
export type TripPatch = NonNullable<
  paths["/v1/viajes/{tripId}"]["patch"]["requestBody"]
>["content"]["application/json"];

/** Lo que devuelve el cliente tipado (la ruta anida `Record<string, never>` en `travelFromPrevious`). */
export type Trip = Extract<Awaited<ReturnType<typeof getTrip>>, { ok: true }>["data"];

const params = (tripId: string) => ({ params: { path: { tripId } } });

export const listTrips = async () =>
  await guarded<{ trips: TripSummary[] }>(async () => await getApiClient().GET("/v1/viajes"));

export const getTrip = async (tripId: string) =>
  await guarded(async () => await getApiClient().GET("/v1/viajes/{tripId}", params(tripId)));

// El 200 («ya existía») y el 201 devuelven el mismo `Trip`.
export const createTrip = async (body: TripCreate) =>
  await guarded(async () => await getApiClient().POST("/v1/viajes", { body }));

export const patchTrip = async (tripId: string, body: TripPatch) =>
  await guarded(
    async () => await getApiClient().PATCH("/v1/viajes/{tripId}", { ...params(tripId), body }),
  );

export const archiveTrip = async (tripId: string) =>
  await guarded(
    async () => await getApiClient().POST("/v1/viajes/{tripId}/archivar", params(tripId)),
  );

export const reopenTrip = async (tripId: string) =>
  await guarded(
    async () => await getApiClient().POST("/v1/viajes/{tripId}/reabrir", params(tripId)),
  );

export const deleteTrip = async (tripId: string) =>
  await guarded<undefined>(
    async () => await getApiClient().DELETE("/v1/viajes/{tripId}", params(tripId)),
  );

/** `near` sesga los resultados hacia un punto; no se guarda ni se registra. */
export const searchPlaces = async (q: string, near?: { lat: number; lng: number }) =>
  await guarded<{ places: Place[] }>(
    async () =>
      await getApiClient().GET("/v1/lugares/buscar", {
        params: { query: { q, ...(near === undefined ? {} : near) } },
      }),
  );
