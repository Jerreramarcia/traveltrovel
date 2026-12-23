import { isOrganizer, type TripSummary } from "../viajes";
import type { Photo } from "./api";

// Lo que la app enseña del álbum según tu rol. Solo oculta: quien decide es la API.

/** Suben organizador, viajero y «Solo gastos»; «Solo ver» no (subir es escribir). */
export const canUploadPhotos = (trip: Pick<TripSummary, "myRole">): boolean =>
  trip.myRole === "organizer" || trip.myRole === "traveler" || trip.myRole === "spender";

/** Recolocan y borran quien la subió y el organizador. */
export const canEditPhoto = (
  trip: Pick<TripSummary, "myRole">,
  photo: Pick<Photo, "mine">,
): boolean => photo.mine || isOrganizer(trip);
