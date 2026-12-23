import type { Stop, Trip } from "../viajes";
import type { Photo } from "./api";

export type AlbumDay = {
  dayNumber: number;
  date: string;
  /** La parada con más fotos del día (en empate, la primera del plan), o `null`. */
  mainStop: Stop | null;
  photos: Photo[];
};

export type Album = {
  days: AlbumDay[];
  /** «Sin ubicación»: sin día o con un día que el viaje ya no tiene. */
  unplaced: Photo[];
  total: number;
  /** Colocadas: las que tienen día. */
  placed: number;
  /** Todas en el orden en que se ven: por días y luego «Sin ubicación». El visor sigue este orden. */
  order: Photo[];
};

/** El álbum por días, con las fotos de cada día en el orden de la API. */
export function buildAlbum(photos: Photo[], trip: Trip): Album {
  const days: AlbumDay[] = [];
  for (const day of trip.days) {
    const dayPhotos = photos.filter((photo) => photo.dayNumber === day.dayNumber);
    if (dayPhotos.length === 0) continue;
    let mainStop: Stop | null = null;
    let most = 0;
    for (const stop of day.stops) {
      const count = dayPhotos.filter((photo) => photo.stopId === stop.id).length;
      if (count > most) {
        most = count;
        mainStop = stop;
      }
    }
    days.push({ dayNumber: day.dayNumber, date: day.date, mainStop, photos: dayPhotos });
  }
  const placedIds = new Set(days.flatMap((day) => day.photos.map((photo) => photo.id)));
  const unplaced = photos.filter((photo) => !placedIds.has(photo.id));
  const order = [...days.flatMap((day) => day.photos), ...unplaced];
  return { days, unplaced, total: photos.length, placed: placedIds.size, order };
}
