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
