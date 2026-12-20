import type { Coordinates, Place } from "../domain/place.js";
import type { Geocoding } from "../application/ports.js";

const DEFAULT_PLACES: Place[] = [
  { name: "Puerta del Sol", address: "Madrid, España", lat: 40.4169, lng: -3.70345 },
  { name: "Plaza Mayor", address: "Madrid, España", lat: 40.41553, lng: -3.70742 },
  { name: "Plaza de España", address: "Madrid, España", lat: 40.42338, lng: -3.71223 },
  { name: "Puerta de Alcalá", address: "Madrid, España", lat: 40.41997, lng: -3.68877 },
  { name: "Templo Senso-ji", address: "Asakusa, Tokio, Japón", lat: 35.71477, lng: 139.79668 },
].map((p) => ({ ...p, source: "search" as const, ref: null }));

const normalize = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/** Geocodificador de pruebas y de desarrollo: sitios precargados, subcadena sin tildes. */
export class InMemoryGeocoding implements Geocoding {
  constructor(private readonly places: Place[] = DEFAULT_PLACES) {}

  search(query: string, opts: { near?: Coordinates; limit: number }): Promise<Place[]> {
    const needle = normalize(query.trim());
    const found = this.places.filter((p) => normalize(p.name).includes(needle));
    return Promise.resolve(found.slice(0, opts.limit));
  }

  reverse(at: Coordinates): Promise<Place | null> {
    const near = this.places.find(
      (p) => Math.abs(p.lat - at.lat) < 0.0005 && Math.abs(p.lng - at.lng) < 0.0005,
    );
    return Promise.resolve(near ?? null);
  }
}
