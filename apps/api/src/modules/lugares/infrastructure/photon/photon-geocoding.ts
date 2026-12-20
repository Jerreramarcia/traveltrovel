import { z } from "zod";
import type { Coordinates, Place } from "../../domain/place.js";
import { PlacesUnavailableError, type Geocoding } from "../../application/ports.js";

export type PhotonGeocodingOptions = {
  baseUrl: string;
  fetch: typeof fetch;
  /** Genérico de la app, sin datos de la persona: `TravelTrovel/<versión de la API>`. */
  userAgent: string;
  timeoutMs: number;
};

const MAX_NAME = 120;
const MAX_ADDRESS = 200;

const FeatureSchema = z.object({
  properties: z.object({
    osm_type: z.string().optional(),
    osm_id: z.number().optional(),
    name: z.string().optional(),
    street: z.string().optional(),
    housenumber: z.string().optional(),
    city: z.string().optional(),
    country: z.string().optional(),
  }),
  geometry: z.object({ coordinates: z.tuple([z.number(), z.number()]) }),
});
const CollectionSchema = z.object({ features: z.array(FeatureSchema) });

const joinNonEmpty = (parts: Array<string | undefined>, separator: string) =>
  parts
    .map((p) => p?.trim())
    .filter((p): p is string => !!p)
    .join(separator);

function toPlace(feature: z.infer<typeof FeatureSchema>): Place | null {
  const p = feature.properties;
  const streetLine = joinNonEmpty([p.street, p.housenumber], " ");
  const name = (p.name?.trim() || streetLine).slice(0, MAX_NAME);
  const [lng, lat] = feature.geometry.coordinates;
  if (!name || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  const address = joinNonEmpty([streetLine, p.city, p.country], ", ").slice(0, MAX_ADDRESS);
  return {
    name,
    address: address || null,
    lat,
    lng,
    source: "search",
    ref: p.osm_type && p.osm_id !== undefined ? `osm:${p.osm_type}:${String(p.osm_id)}` : null,
  };
}

/**
 * Único sitio que conoce Photon (URL, parámetros y formato de respuesta). Cualquier fallo del
 * proveedor es `PlacesUnavailableError` con mensaje fijo: ni la consulta ni las coordenadas
 * llegan a un error.
 */
export class PhotonGeocoding implements Geocoding {
  constructor(private readonly options: PhotonGeocodingOptions) {}

  async search(query: string, opts: { near?: Coordinates; limit: number }): Promise<Place[]> {
    const params = new URLSearchParams({ q: query, limit: String(opts.limit), lang: "default" });
    if (opts.near) {
      params.set("lat", String(opts.near.lat));
      params.set("lon", String(opts.near.lng));
    }
    return await this.request("/api", params);
  }

  async reverse(at: Coordinates): Promise<Place | null> {
    const params = new URLSearchParams({
      lat: String(at.lat),
      lon: String(at.lng),
      lang: "default",
    });
    return (await this.request("/reverse", params))[0] ?? null;
  }

  private async request(path: string, params: URLSearchParams): Promise<Place[]> {
    const { baseUrl, userAgent, timeoutMs } = this.options;
    const url = `${baseUrl.replace(/\/+$/, "")}${path}?${params.toString()}`;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new PlacesUnavailableError("Places provider timed out"));
      }, timeoutMs);
    });
    const work = async (): Promise<Place[]> => {
      const response = await this.options.fetch(url, {
        headers: { "User-Agent": userAgent, Accept: "application/json" },
        signal: controller.signal,
      });
      if (!response.ok) throw new PlacesUnavailableError("Places provider answered an error");
      const parsed = CollectionSchema.parse(await response.json());
      return parsed.features.flatMap((f) => toPlace(f) ?? []);
    };
    try {
      return await Promise.race([work(), timeout]);
    } catch (error) {
      if (error instanceof PlacesUnavailableError) throw error;
      throw new PlacesUnavailableError("Places provider unavailable");
    } finally {
      clearTimeout(timer);
    }
  }
}
