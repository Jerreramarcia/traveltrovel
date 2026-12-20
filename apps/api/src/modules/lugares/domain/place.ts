export type Coordinates = { lat: number; lng: number };

export type Place = Coordinates & {
  name: string;
  address: string | null;
  source: "search" | "map" | "link";
  ref: string | null;
};

export type TravelEstimate = {
  distanceMeters: number;
  minutes: number;
  mode: "walk";
  estimator: string;
};

/**
 * Sitio en un punto: el nombre y la dirección de `named` si el proveedor lo conocía; si no, las
 * propias coordenadas como nombre (el punto sirve igual). Un solo formato para enlaces y mapa.
 */
export function placeAtPoint(
  at: Coordinates,
  source: Place["source"],
  named: Pick<Place, "name" | "address"> | null,
): Place {
  return {
    name: named?.name ?? `${at.lat.toFixed(5)}, ${at.lng.toFixed(5)}`,
    address: named?.address ?? null,
    lat: at.lat,
    lng: at.lng,
    source,
    ref: null,
  };
}
