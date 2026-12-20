// Comprobación en compilación: los tipos del dominio de `viajes` y los de `lugares` son copias
// estructurales (el dominio solo puede importar `@app/shared`) y tienen que encajar en los dos sentidos.
import type { Place, TravelEstimate } from "../../lugares/index.js";
import type { StopTravel, TripPlace } from "../domain/trip.js";

type Equal<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type Assert<T extends true> = T;

export type PlaceMatchesTripPlace = Assert<Equal<Place, TripPlace>>;
export type TravelEstimateMatchesStopTravel = Assert<Equal<TravelEstimate, StopTravel>>;
