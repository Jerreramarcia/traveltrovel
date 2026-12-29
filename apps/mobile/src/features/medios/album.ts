import type { Trip } from "../viajes";

type Placeable = { id: string; dayNumber: number | null };

export type AlbumDay<T> = { dayNumber: number; date: string; media: T[] };

export type Album<T> = {
  days: AlbumDay<T>[];
  /** «Sin día»: sin día o con un día que el viaje ya no tiene. */
  unplaced: T[];
  /** Todo en el orden en que se ve: por días y luego «Sin día». El visor sigue este orden. */
  order: T[];
};

/** El álbum por días, con las fotos y vídeos de cada día en el orden en que llegan. */
export function buildAlbum<T extends Placeable>(media: T[], trip: Trip): Album<T> {
  const days: AlbumDay<T>[] = [];
  for (const day of trip.days) {
    const ofDay = media.filter((one) => one.dayNumber === day.dayNumber);
    if (ofDay.length > 0) days.push({ dayNumber: day.dayNumber, date: day.date, media: ofDay });
  }
  const placed = days.flatMap((day) => day.media);
  const placedIds = new Set(placed.map((one) => one.id));
  const unplaced = media.filter((one) => !placedIds.has(one.id));
  return { days, unplaced, order: [...placed, ...unplaced] };
}
