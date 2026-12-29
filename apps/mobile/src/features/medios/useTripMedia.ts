import { type InfiniteData, useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo } from "react";
import { useSession } from "../identidad";
import {
  deletePhoto,
  deleteVideo,
  type Photo,
  type PhotoPlacement,
  updatePhoto,
  updateVideo,
  type Video,
  type VideoList,
} from "./api";
import { photosKey, usePhotos, videosKey, videosPage } from "./usePhotos";

// La colección única de fotos y vídeos de un viaje: la pintan el álbum, la rejilla del día y el
// visor; el diario solo usa su forma, `TripMedia`.

/** Una foto o un vídeo del viaje. */
export type TripMedia = {
  id: string;
  kind: "photo" | "video";
  dayNumber: number | null;
  stopId: string | null;
  takenAt: string | null;
  /** El recuerdo al que pertenece; la lista de fotos no lo dice (`null`). */
  memoryId: string | null;
  private: boolean;
  mine: boolean;
  uploadedBy: string | null;
  width: number;
  height: number;
  durationSeconds: number | null;
};

const shared = (one: Photo | Video) => ({
  id: one.id,
  dayNumber: one.dayNumber,
  stopId: one.stopId,
  takenAt: one.takenAt,
  private: one.private,
  mine: one.mine,
  uploadedBy: one.uploadedBy?.name ?? null,
  width: one.width,
  height: one.height,
});

export const photoMedia = (photo: Photo): TripMedia => ({
  ...shared(photo),
  kind: "photo",
  memoryId: null,
  durationSeconds: null,
});

export const videoMedia = (video: Video): TripMedia => ({
  ...shared(video),
  kind: "video",
  memoryId: video.memoryId,
  durationSeconds: video.durationSeconds,
});

// Por `takenAt` (sin fecha, al final, como en la API) y luego por id.
const sortKey = (one: TripMedia) => `${one.takenAt ?? "~"} ${one.id}`;
const byTaken = (a: TripMedia, b: TripMedia) =>
  sortKey(a) < sortKey(b) ? -1 : sortKey(a) > sortKey(b) ? 1 : 0;

/** Todos los vídeos del viaje, por páginas, como `usePhotos`. */
function useVideos(tripId: string) {
  const { status } = useSession();
  const query = useInfiniteQuery({
    queryKey: videosKey(tripId),
    enabled: status === "signedIn",
    initialPageParam: null as string | null,
    queryFn: videosPage(tripId),
    getNextPageParam: (last) => last.nextCursor,
    select: (data: InfiniteData<VideoList, string | null>): Video[] =>
      data.pages.flatMap((page) => page.videos),
  });
  const { hasNextPage, isFetchingNextPage, isError, fetchNextPage } = query;
  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage && !isError) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, isError, fetchNextPage]);
  return query;
}

/**
 * Las fotos y los vídeos del viaje juntos, en un solo orden y agrupados por día (`null`: sin día).
 * Con una de las dos listas fallida, `media` lleva la otra y `error` el fallo.
 */
export function useTripMedia(tripId: string) {
  const photos = usePhotos(tripId);
  const videos = useVideos(tripId);
  const media = useMemo(
    () =>
      [...(photos.data ?? []).map(photoMedia), ...(videos.data ?? []).map(videoMedia)].sort(
        byTaken,
      ),
    [photos.data, videos.data],
  );
  const byDay = useMemo(() => {
    const days = new Map<number | null, TripMedia[]>();
    for (const one of media) {
      const day = days.get(one.dayNumber);
      if (day === undefined) days.set(one.dayNumber, [one]);
      else day.push(one);
    }
    return days;
  }, [media]);
  return {
    media,
    byDay,
    isLoading: photos.isLoading || videos.isLoading,
    /** Las dos listas han llegado alguna vez: solo entonces se sabe que no hay nada. */
    loaded: photos.data !== undefined && videos.data !== undefined,
    error: photos.error ?? videos.error,
    /** Vuelve a pedir las dos listas. */
    refetch: () => Promise.all([photos.refetch(), videos.refetch()]),
  };
}

/** Vuelve a pedir las fotos y los vídeos del viaje: «deslizar para recargar» de quien los pinta. */
export function useRefreshTripMedia(tripId: string) {
  const queryClient = useQueryClient();
  return useCallback(async () => {
    await queryClient.refetchQueries({ queryKey: photosKey(tripId) });
  }, [queryClient, tripId]);
}

type Target = Pick<TripMedia, "id" | "kind">;

/** Recoloca una foto o un vídeo y recarga el álbum. */
export function useMoveMedia(tripId: string) {
  const queryClient = useQueryClient();
  return useCallback(
    async ({ id, kind }: Target, placement: PhotoPlacement) => {
      const result = await (kind === "photo" ? updatePhoto : updateVideo)(tripId, id, placement);
      if (result.ok) await queryClient.invalidateQueries({ queryKey: photosKey(tripId) });
      return result;
    },
    [queryClient, tripId],
  );
}

/**
 * Borra una foto o un vídeo y pide de nuevo el álbum sin esperarlo (el visor se cierra antes de que
 * desaparezca de la lista). Si ya no estaba, cuenta como borrado.
 */
export function useDeleteMedia(tripId: string) {
  const queryClient = useQueryClient();
  return useCallback(
    async ({ id, kind }: Target) => {
      const result = await (kind === "photo" ? deletePhoto : deleteVideo)(tripId, id);
      const gone = result.ok || result.status === 404;
      if (gone) void queryClient.invalidateQueries({ queryKey: photosKey(tripId) });
      return gone;
    },
    [queryClient, tripId],
  );
}

/** Mueve varios, de uno en uno, y recarga el álbum una vez. Devuelve los que no se pudieron. */
export function useMoveManyMedia(tripId: string) {
  const queryClient = useQueryClient();
  return useCallback(
    async (targets: readonly Target[], placement: PhotoPlacement) => {
      const failed: Target[] = [];
      for (const target of targets) {
        const update = target.kind === "photo" ? updatePhoto : updateVideo;
        if (!(await update(tripId, target.id, placement)).ok) failed.push(target);
      }
      if (failed.length < targets.length) {
        await queryClient.invalidateQueries({ queryKey: photosKey(tripId) });
      }
      return failed;
    },
    [queryClient, tripId],
  );
}
