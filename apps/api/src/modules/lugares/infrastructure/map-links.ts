import type { Coordinates, Place } from "../domain/place.js";
import {
  PlacesUnavailableError,
  type Geocoding,
  type MapLinkResolver,
} from "../application/ports.js";

export type LinkMapResolverOptions = {
  fetch: typeof fetch;
  geocoding: Geocoding;
  /** Plazo de cada salto de un enlace corto. */
  timeoutMs?: number;
};

const MAX_REDIRECTS = 3;
const DEFAULT_TIMEOUT_MS = 4000;
const MAX_NAME = 120;
const URL_IN_TEXT = /https?:\/\/[^\s<>"']+/i;
const OTHER_SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;
const COORDINATES = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/;
const PIN = /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/;
const VIEWPORT = /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/;

/** Enlaces cortos de Google: son los únicos que se piden (`fetch`) para seguir su redirección. */
function isShortLink(url: URL): boolean {
  return url.hostname === "maps.app.goo.gl" || url.hostname === "goo.gl";
}

/**
 * Lista de lo que se lee y se sigue. Todo lo demás se rechaza sin pedirlo: el Worker nunca pide
 * URLs arbitrarias.
 */
function isAllowed(url: URL): boolean {
  if (url.protocol !== "https:" || url.port || url.username || url.password) return false;
  const maps = url.pathname === "/maps" || url.pathname.startsWith("/maps/");
  switch (url.hostname) {
    case "maps.app.goo.gl":
    case "maps.apple.com":
      return true;
    case "goo.gl":
    case "www.google.com":
    case "google.com":
    case "maps.google.com":
      return maps;
    default:
      return false;
  }
}

const safeDecode = (text: string) => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
};
const decode = (text: string) => safeDecode(text.replace(/\+/g, " ")).trim();

function toCoordinates(lat: string, lng: string): Coordinates | null {
  const point = { lat: Number(lat), lng: Number(lng) };
  return Math.abs(point.lat) <= 90 && Math.abs(point.lng) <= 180 ? point : null;
}

const coordinatesIn = (text: string | null): Coordinates | null | undefined => {
  const match = text ? COORDINATES.exec(text) : null;
  return match ? toCoordinates(match[1] as string, match[2] as string) : undefined;
};

type Extracted = { at: Coordinates | null; name: string | null };

/** Lee coordenadas y nombre de una URL ya permitida de Google Maps o Apple Maps. */
function extract(url: URL): Extracted {
  const params = url.searchParams;
  const full = safeDecode(url.pathname + url.search + url.hash);
  let at: Coordinates | null = null;

  const pin = PIN.exec(full);
  const viewport = VIEWPORT.exec(full);
  if (pin) at = toCoordinates(pin[1] as string, pin[2] as string);
  else if (viewport) at = toCoordinates(viewport[1] as string, viewport[2] as string);
  else {
    for (const key of ["ll", "coordinate", "query", "q", "center", "destination"]) {
      const found = coordinatesIn(params.get(key));
      if (found !== undefined) {
        at = found;
        break;
      }
    }
  }
  // Coordenadas escritas pero fuera de rango: el enlace no es válido.
  const wroteCoordinates = pin ?? viewport ?? null;
  if (!at && wroteCoordinates) return { at: null, name: null };

  let name: string | null = null;
  const segments = url.pathname.split("/").filter(Boolean);
  const kind = segments.findIndex((s) => s === "place" || s === "search");
  const segment = kind >= 0 ? segments[kind + 1] : undefined;
  if (segment && !segment.startsWith("@") && !COORDINATES.test(decode(segment))) {
    name = decode(segment);
  }
  for (const key of ["q", "query", "name", "address"]) {
    const value = params.get(key);
    if (!name && value && coordinatesIn(value) === undefined) name = value.trim();
  }
  return { at, name: name || null };
}

const formatPoint = (at: Coordinates) => `${at.lat.toFixed(5)}, ${at.lng.toFixed(5)}`;

/**
 * Resuelve lo que se pega en «Añadir sitio»: un enlace de Google o Apple Maps, o una dirección.
 * Solo lee enlaces de la lista (`isAllowed`) y sigue como mucho 3 redirecciones, cada salto
 * dentro de la lista y sin pedir nunca un destino de fuera.
 */
export class LinkMapResolver implements MapLinkResolver {
  constructor(private readonly options: LinkMapResolverOptions) {}

  async resolve(text: string): Promise<Place | null> {
    const trimmed = text.trim();
    if (!trimmed) return null;
    const link = URL_IN_TEXT.exec(trimmed)?.[0];
    if (!link) {
      // Con esquema (`ftp://…`) es un enlace que no leemos, no una dirección que buscar.
      return OTHER_SCHEME.test(trimmed) ? null : await this.search(trimmed);
    }

    let current = this.parse(link);
    if (!current || !isAllowed(current)) return null;
    for (let redirects = 0; isShortLink(current);) {
      const next = await this.followOnce(current);
      redirects += 1;
      if (!next || redirects > MAX_REDIRECTS || !isAllowed(next)) return null;
      current = next;
    }

    const { at, name } = extract(current);
    if (at) return await this.atPoint(at, name);
    return name ? await this.search(name) : null;
  }

  private parse(link: string, base?: URL): URL | null {
    try {
      return new URL(link, base);
    } catch {
      return null;
    }
  }

  /** Un salto de un enlace corto: la URL a la que redirige, o null si no redirige. */
  private async followOnce(url: URL): Promise<URL | null> {
    let response: Response;
    try {
      response = await this.options.fetch(url.toString(), {
        redirect: "manual",
        signal: AbortSignal.timeout(this.options.timeoutMs ?? DEFAULT_TIMEOUT_MS),
      });
    } catch {
      throw new PlacesUnavailableError("Map link provider unavailable");
    }
    const location = response.headers.get("location");
    if (response.status < 300 || response.status > 399 || !location) return null;
    return this.parse(location, url);
  }

  private async search(query: string): Promise<Place | null> {
    const [first] = await this.options.geocoding.search(query, { limit: 1 });
    return first ? { ...first, source: "link" } : null;
  }

  private async atPoint(at: Coordinates, name: string | null): Promise<Place> {
    if (name) {
      return { name: name.slice(0, MAX_NAME), address: null, ...at, source: "link", ref: null };
    }
    // El nombre es un adorno: si el proveedor falla, el punto sirve igual con sus coordenadas.
    let named: Place | null = null;
    try {
      named = await this.options.geocoding.reverse(at);
    } catch (error) {
      if (!(error instanceof PlacesUnavailableError)) throw error;
    }
    return {
      name: named?.name ?? formatPoint(at),
      address: named?.address ?? null,
      ...at,
      source: "link",
      ref: null,
    };
  }
}
