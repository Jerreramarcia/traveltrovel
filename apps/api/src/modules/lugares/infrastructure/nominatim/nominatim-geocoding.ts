import { z } from "zod";
import type { Coordinates, Place } from "../../domain/place.js";
import { PlacesUnavailableError, type Geocoding } from "../../application/ports.js";

/**
 * Puerta del límite global de peticiones al proveedor (política de Nominatim: ~1 por segundo).
 * `tryAcquire` es falso cuando el cupo está agotado.
 */
export interface RequestGate {
  tryAcquire(): Promise<boolean>;
}

/** Caché de respuestas ya validadas. Los valores son texto (JSON) y caducan por sí solos. */
export interface GeocodingCache {
  get(key: string): Promise<string | undefined>;
  put(key: string, value: string, ttlSeconds: number): Promise<void>;
}

/**
 * Caché en memoria del isolate, con caducidad y un máximo de entradas (se descarta la menos
 * usada). Solo guarda búsquedas por texto. Es la primera capa: sigue funcionando aunque la Cache
 * API de Workers no haga nada (p. ej. en `workers.dev`).
 */
export class LruGeocodingCache implements GeocodingCache {
  private readonly entries = new Map<string, { value: string; expiresAt: number }>();
  constructor(
    private readonly maxEntries: number,
    private readonly ttlSeconds: number,
    private readonly now: () => number = () => Date.now(),
  ) {}

  get(key: string): Promise<string | undefined> {
    const entry = this.entries.get(key);
    if (!entry) return Promise.resolve(undefined);
    this.entries.delete(key);
    if (entry.expiresAt <= this.now()) return Promise.resolve(undefined);
    this.entries.set(key, entry);
    return Promise.resolve(entry.value);
  }

  put(key: string, value: string): Promise<void> {
    this.entries.delete(key);
    this.entries.set(key, { value, expiresAt: this.now() + this.ttlSeconds * 1000 });
    while (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next();
      if (oldest.done) break;
      this.entries.delete(oldest.value);
    }
    return Promise.resolve();
  }
}

/** Caché en memoria, para tests. */
export class InMemoryGeocodingCache implements GeocodingCache {
  private readonly entries = new Map<string, string>();
  get(key: string): Promise<string | undefined> {
    return Promise.resolve(this.entries.get(key));
  }
  put(key: string, value: string): Promise<void> {
    this.entries.set(key, value);
    return Promise.resolve();
  }
}

export type NominatimGeocodingOptions = {
  baseUrl: string;
  fetch: typeof fetch;
  /** Identifica la app con un contacto (política de uso): `TravelTrovel/<versión> (+<url>)`. */
  userAgent: string;
  timeoutMs: number;
  /** Se consulta antes de cada llamada real al proveedor, nunca en un acierto de caché. */
  gate: RequestGate;
  /** Caché del isolate (LRU), se mira primero. Solo búsquedas por texto. */
  memory?: GeocodingCache;
  /** Caché compartida (Cache API de Workers). Solo búsquedas por texto: nunca la ubicación. */
  cache?: GeocodingCache;
};

const MAX_NAME = 120;
const MAX_ADDRESS = 200;
/** Nominatim admite como mucho 40 resultados. */
const MAX_LIMIT = 40;
const CACHE_TTL_SECONDS = 24 * 60 * 60;
/** Mitad del lado, en grados, de la caja que sesga la búsqueda hacia `near`. */
const VIEWBOX_DEGREES = 1;

const ItemSchema = z.object({
  osm_type: z.string().optional(),
  osm_id: z.number().optional(),
  lat: z.string(),
  lon: z.string(),
  name: z.string().optional(),
  display_name: z.string().optional(),
  address: z.record(z.string(), z.string()).optional(),
});
type Item = z.infer<typeof ItemSchema>;
const ListSchema = z.array(z.unknown());
const ReverseSchema = z.union([z.object({ error: z.unknown() }), ItemSchema]);

const PlaceSchema = z.object({
  name: z.string(),
  address: z.string().nullable(),
  lat: z.number(),
  lng: z.number(),
  source: z.literal("search"),
  ref: z.string().nullable(),
});
const CachedSearchSchema = z.array(PlaceSchema);

const joinNonEmpty = (parts: Array<string | undefined>, separator: string) =>
  parts
    .map((p) => p?.trim())
    .filter((p): p is string => !!p)
    .join(separator);

const normaliseQuery = (query: string) => query.trim().replace(/\s+/g, " ").toLowerCase();

function toPlace(item: Item): Place | null {
  const a = item.address ?? {};
  const road = joinNonEmpty([a["road"] ?? a["pedestrian"] ?? a["footway"], a["house_number"]], " ");
  const name = (item.name?.trim() || item.display_name?.split(",")[0]?.trim() || "").slice(
    0,
    MAX_NAME,
  );
  const lat = Number(item.lat);
  const lng = Number(item.lon);
  if (!name || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  const address = joinNonEmpty(
    [
      road,
      a["suburb"] ?? a["neighbourhood"],
      a["city"] ?? a["town"] ?? a["village"] ?? a["municipality"],
      a["country"],
    ],
    ", ",
  ).slice(0, MAX_ADDRESS);
  const typeLetter = item.osm_type?.[0]?.toUpperCase();
  return {
    name,
    address: address || null,
    lat,
    lng,
    source: "search",
    ref:
      typeLetter && item.osm_id !== undefined ? `osm:${typeLetter}:${String(item.osm_id)}` : null,
  };
}

/**
 * Único sitio que conoce Nominatim (URL, parámetros y formato de respuesta). Cualquier fallo del
 * proveedor, o el cupo global agotado, es `PlacesUnavailableError` con mensaje fijo: ni la
 * consulta ni las coordenadas llegan a un error.
 */
export class NominatimGeocoding implements Geocoding {
  constructor(private readonly options: NominatimGeocodingOptions) {}

  async search(query: string, opts: { near?: Coordinates; limit: number }): Promise<Place[]> {
    const limit = Math.min(Math.max(Math.trunc(opts.limit), 1), MAX_LIMIT);
    const params = new URLSearchParams({
      q: query,
      format: "jsonv2",
      limit: String(limit),
      addressdetails: "1",
    });
    // Se redondea a ~1 km: basta para sesgar, y el sesgo exacto de cada persona no sale del Worker.
    const near = opts.near && {
      lat: Math.round(opts.near.lat * 100) / 100,
      lng: Math.round(opts.near.lng * 100) / 100,
    };
    if (near) {
      const d = VIEWBOX_DEGREES;
      const west = Math.max(near.lng - d, -180);
      const east = Math.min(near.lng + d, 180);
      const north = Math.min(near.lat + d, 90);
      const south = Math.max(near.lat - d, -90);
      params.set("viewbox", [west, north, east, south].map(String).join(","));
      params.set("bounded", "0");
    }
    const key = `search?${new URLSearchParams({
      q: normaliseQuery(query),
      limit: String(limit),
      ...(near ? { near: `${String(near.lat)},${String(near.lng)}` } : {}),
    }).toString()}`;
    const cached = await this.cacheGet(key, CachedSearchSchema);
    if (cached) return cached;
    const places = await this.call("/search", params, async (response) => {
      const list = ListSchema.parse(await response.json());
      return list.flatMap((raw) => {
        const parsed = ItemSchema.safeParse(raw);
        return parsed.success ? (toPlace(parsed.data) ?? []) : [];
      });
    });
    await this.cachePut(key, places);
    return places;
  }

  async reverse(at: Coordinates): Promise<Place | null> {
    const params = new URLSearchParams({
      lat: String(at.lat),
      lon: String(at.lng),
      format: "jsonv2",
      zoom: "18",
      addressdetails: "1",
    });
    // Sin caché: el punto puede ser la ubicación de la persona y no se guarda (spec §4).
    return await this.call("/reverse", params, async (response) => {
      const parsed = ReverseSchema.parse(await response.json());
      return "error" in parsed ? null : toPlace(parsed);
    });
  }

  /** Primero la caché del isolate, luego la compartida; un acierto compartido rellena la primera. */
  private async cacheGet<T>(key: string, schema: z.ZodType<T>): Promise<T | undefined> {
    const { memory, cache } = this.options;
    for (const layer of [memory, cache]) {
      if (!layer) continue;
      try {
        const raw = await layer.get(key);
        if (raw === undefined) continue;
        const parsed = schema.safeParse(JSON.parse(raw));
        if (!parsed.success) continue;
        if (layer === cache) await memory?.put(key, raw, CACHE_TTL_SECONDS).catch(() => undefined);
        return parsed.data;
      } catch {
        // Una caché caída no debe tumbar la búsqueda.
      }
    }
    return undefined;
  }

  private async cachePut(key: string, value: unknown): Promise<void> {
    const raw = JSON.stringify(value);
    for (const layer of [this.options.memory, this.options.cache]) {
      try {
        await layer?.put(key, raw, CACHE_TTL_SECONDS);
      } catch {
        // Una caché caída no debe tumbar la búsqueda.
      }
    }
  }

  private async call<T>(
    path: string,
    params: URLSearchParams,
    read: (response: Response) => Promise<T>,
  ): Promise<T> {
    const { baseUrl, userAgent, timeoutMs, gate } = this.options;
    const url = `${baseUrl.replace(/\/+$/, "")}${path}?${params.toString()}`;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new PlacesUnavailableError("Places provider timed out"));
      }, timeoutMs);
    });
    const work = async (): Promise<T> => {
      if (!(await gate.tryAcquire())) {
        throw new PlacesUnavailableError("Places provider rate limit reached");
      }
      // Sin `Accept-Language`: los nombres quedan en el idioma local del sitio.
      const response = await this.options.fetch(url, {
        headers: { "User-Agent": userAgent, Accept: "application/json" },
        signal: controller.signal,
      });
      if (!response.ok) throw new PlacesUnavailableError("Places provider answered an error");
      return await read(response);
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
