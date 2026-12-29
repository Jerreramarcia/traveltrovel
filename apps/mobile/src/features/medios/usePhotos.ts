import { type InfiniteData, useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect } from "react";
import type { ApiResult } from "../../lib/apiResult";
import { useSession } from "../identidad";
import { downloadWithSession, fileCache, type OfflineTripPrefetch } from "../sinconexion";
import { ApiFailure } from "../viajes";
import {
  deletePhoto,
  type Photo,
  type PhotoList,
  type PhotoPlacement,
  listPhotos,
  photoUri,
  updatePhoto,
} from "./api";

/** Clave de la caché del álbum de un viaje. */
export const photosKey = (tripId: string) => ["fotos", tripId] as const;
/**
 * Clave de la caché de los vídeos de un viaje. Bajo la del álbum, como el diario: lo que invalide
 * o borre las fotos del viaje (también al cambiar de cuenta) se lleva los vídeos.
 */
export const videosKey = (tripId: string) => [...photosKey(tripId), "videos"] as const;

function unwrap<T>(result: ApiResult<T>): T {
  if (!result.ok) throw new ApiFailure(result);
  return result.data;
}

/** Clave de la miniatura de una foto en la caché del móvil (como en R2). */
export const photoThumbKey = (tripId: string, photoId: string) =>
  `trips/${tripId}/photos/${photoId}-thumb.jpg`;

/** Un viaje tiene como mucho 1.000 fotos: cinco páginas. */
const MAX_PAGES = 5;
const photosPage =
  (tripId: string) =>
  async ({ pageParam }: { pageParam: string | null }): Promise<PhotoList> =>
    unwrap(await listPhotos(tripId, pageParam));

/**
 * Todas las fotos del viaje, por páginas: en cuanto llega una se pide la siguiente (un viaje tiene
 * como mucho 1.000, cinco páginas). `data` es la lista entera de lo ya cargado.
 */
export function usePhotos(tripId: string) {
  const { status } = useSession();
  const query = useInfiniteQuery({
    queryKey: photosKey(tripId),
    enabled: status === "signedIn",
    initialPageParam: null as string | null,
    queryFn: photosPage(tripId),
    getNextPageParam: (last) => last.nextCursor,
    select: (data: InfiniteData<PhotoList, string | null>): Photo[] =>
      data.pages.flatMap((page) => page.photos),
  });
  const { hasNextPage, isFetchingNextPage, isError, fetchNextPage } = query;
  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage && !isError) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, isError, fetchNextPage]);
  return query;
}

/**
 * Sin conexión: el álbum entero y, solo con wifi, las miniaturas en el móvil de la cuenta (las
 * fotos grandes no se guardan).
 */
export const prefetchPhotosForOffline: OfflineTripPrefetch = async (
  queryClient,
  tripId,
  { profileId, wifi },
) => {
  const album = await queryClient.infiniteQuery({
    queryKey: photosKey(tripId),
    queryFn: photosPage(tripId),
    initialPageParam: null as string | null,
    getNextPageParam: (last: PhotoList) => last.nextCursor,
    pages: MAX_PAGES,
    staleTime: 0,
  });
  if (!wifi) return;
  for (const photo of album.pages.flatMap((page) => page.photos)) {
    await fileCache.get(
      profileId,
      photoThumbKey(tripId, photo.id),
      downloadWithSession(profileId, photoUri(tripId, photo.id, "thumb")),
    );
  }
};

/** Recoloca una foto y recarga el álbum. */
export function useMovePhoto(tripId: string) {
  const queryClient = useQueryClient();
  return useCallback(
    async (photoId: string, placement: PhotoPlacement) => {
      const result = await updatePhoto(tripId, photoId, placement);
      if (result.ok) await queryClient.invalidateQueries({ queryKey: photosKey(tripId) });
      return result;
    },
    [queryClient, tripId],
  );
}

/**
 * Borra una foto y pide de nuevo el álbum sin esperarlo (el visor se cierra antes de que la foto
 * desaparezca de la lista). Si ya no estaba, cuenta como borrada.
 */
export function useDeletePhoto(tripId: string) {
  const queryClient = useQueryClient();
  return useCallback(
    async (photoId: string) => {
      const result = await deletePhoto(tripId, photoId);
      const gone = result.ok || result.status === 404;
      if (gone) void queryClient.invalidateQueries({ queryKey: photosKey(tripId) });
      return gone;
    },
    [queryClient, tripId],
  );
}
