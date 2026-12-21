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

export type Trip =
  paths["/v1/viajes/{tripId}"]["get"]["responses"][200]["content"]["application/json"];
export type Stop = Trip["days"][number]["stops"][number];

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

export type StopCreate = NonNullable<
  paths["/v1/viajes/{tripId}/paradas"]["post"]["requestBody"]
>["content"]["application/json"];
export type StopPatch = NonNullable<
  paths["/v1/viajes/{tripId}/paradas/{stopId}"]["patch"]["requestBody"]
>["content"]["application/json"];
export type StopMove = NonNullable<
  paths["/v1/viajes/{tripId}/paradas/{stopId}/mover"]["post"]["requestBody"]
>["content"]["application/json"];

const stopParams = (tripId: string, stopId: string) => ({ params: { path: { tripId, stopId } } });

// Toda operación sobre paradas devuelve el viaje entero.
// El 201 y el reintento con el mismo `id` devuelven lo mismo.
export const addStop = async (tripId: string, body: StopCreate) =>
  await guarded(
    async () =>
      await getApiClient().POST("/v1/viajes/{tripId}/paradas", { ...params(tripId), body }),
  );

export const patchStop = async (tripId: string, stopId: string, body: StopPatch) =>
  await guarded(
    async () =>
      await getApiClient().PATCH("/v1/viajes/{tripId}/paradas/{stopId}", {
        ...stopParams(tripId, stopId),
        body,
      }),
  );

export const deleteStop = async (tripId: string, stopId: string) =>
  await guarded(
    async () =>
      await getApiClient().DELETE(
        "/v1/viajes/{tripId}/paradas/{stopId}",
        stopParams(tripId, stopId),
      ),
  );

export const moveStop = async (tripId: string, stopId: string, body: StopMove) =>
  await guarded(
    async () =>
      await getApiClient().POST("/v1/viajes/{tripId}/paradas/{stopId}/mover", {
        ...stopParams(tripId, stopId),
        body,
      }),
  );

/**
 * Sitio en un punto del mapa. Las coordenadas van en el cuerpo de un POST (nunca en la URL, que
 * Cloudflare registra) y no se guardan ni se registran. Si el geocodificador no sabe nada ahí, el servidor
 * devuelve un sitio nombrado con las coordenadas.
 */
export const reversePlace = async (lat: number, lng: number) =>
  await guarded<{ place: Place }>(
    async () => await getApiClient().POST("/v1/lugares/inverso", { body: { lat, lng } }),
  );

/** Sitio al que apunta un enlace de Google o Apple Maps (400 `PLACE_LINK_UNRECOGNIZED` si no). */
export const resolvePlaceLink = async (text: string) =>
  await guarded<{ place: Place }>(
    async () => await getApiClient().POST("/v1/lugares/enlace", { body: { text } }),
  );

export type Travel = NonNullable<Stop["travelFromPrevious"]>;

/**
 * Traslado a pie entre dos puntos. Las coordenadas (pueden ser las del teléfono) solo viajan a
 * nuestra API, en el cuerpo de un POST y nunca en la URL: no se guardan ni se registran.
 */
export const getTravel = async (
  from: { lat: number; lng: number },
  to: { lat: number; lng: number },
) =>
  await guarded<Travel>(
    async () =>
      await getApiClient().POST("/v1/lugares/traslado", {
        body: { fromLat: from.lat, fromLng: from.lng, toLat: to.lat, toLng: to.lng },
      }),
  );
