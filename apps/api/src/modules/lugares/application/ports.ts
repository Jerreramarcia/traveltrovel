import type { Coordinates, Place, TravelEstimate } from "../domain/place.js";

/** El proveedor de búsqueda no responde, tarda demasiado o devuelve algo inválido. */
export class PlacesUnavailableError extends Error {
  constructor(message = "Places provider unavailable") {
    super(message);
    this.name = "PlacesUnavailableError";
  }
}

export interface Geocoding {
  /** Los fallos del proveedor lanzan `PlacesUnavailableError`. */
  search(query: string, opts: { near?: Coordinates; limit: number }): Promise<Place[]>;
  reverse(at: Coordinates): Promise<Place | null>;
}

export interface TravelTimeEstimator {
  estimate(from: Coordinates, to: Coordinates): Promise<TravelEstimate>;
}

export interface MapLinkResolver {
  resolve(text: string): Promise<Place | null>;
}

export interface TimeZoneLookup {
  zoneAt(at: Coordinates): string;
}
