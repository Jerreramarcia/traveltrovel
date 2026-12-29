import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import type { Trip } from "../viajes";
import { buildAlbum } from "./album";
import { photoUri } from "./api";
import { MediaGrid } from "./MediaGrid";
import type { ImageSource } from "./MediaTile";
import { useMediaHeaders } from "./tripMedia";
import { useTripMedia } from "./useTripMedia";

/**
 * Lo que el Plan del viaje (boceto TimelineFoto) necesita de la colección de fotos y vídeos, para
 * que la ruta se lo pase (`viajes` no conoce `medios`):
 * - `covers`: la primera foto de cada parada, de donde salen la portada del día y las miniaturas;
 * - `photoCount`: cuántas fotos y vídeos tiene el viaje (`null` hasta que llegan las dos listas);
 * - `moreForDay`: las del día sin parada, en cuadrícula («Más fotos de este día»), o `null`.
 */
export function useTimelineMedia(trip: Trip | undefined, tripId: string) {
  const router = useRouter();
  const headers = useMediaHeaders();
  const { media, loaded, refetch } = useTripMedia(tripId);
  const covers: Record<string, ImageSource> = {};
  // `media` va por fecha de la foto: la primera de cada parada es su portada.
  for (const one of media) {
    if (one.kind === "photo" && one.stopId !== null && covers[one.stopId] === undefined) {
      covers[one.stopId] = { uri: photoUri(tripId, one.id, "image"), headers };
    }
  }
  const order = trip === undefined ? [] : buildAlbum(media, trip).order;
  const moreForDay = (dayNumber: number): ReactNode => {
    const loose = media.filter((one) => one.dayNumber === dayNumber && one.stopId === null);
    if (trip === undefined || loose.length === 0) return null;
    return (
      <MediaGrid
        trip={trip}
        media={loose}
        numberOf={(one) => order.indexOf(one) + 1}
        onPress={(one) => {
          router.push(`/viajes/${tripId}/fotos/${one.id}`);
        }}
      />
    );
  };
  return { covers, photoCount: loaded ? media.length : null, moreForDay, refresh: refetch };
}
