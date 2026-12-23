import { type InfiniteData, useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect } from "react";
import type { ApiResult } from "../../lib/apiResult";
import { useSession } from "../identidad";
import { ApiFailure } from "../viajes";
import {
  deletePhoto,
  type Photo,
  type PhotoList,
  type PhotoPlacement,
  listPhotos,
  updatePhoto,
} from "./api";

/** Clave de la caché del álbum de un viaje. */
export const photosKey = (tripId: string) => ["fotos", tripId] as const;

function unwrap<T>(result: ApiResult<T>): T {
  if (!result.ok) throw new ApiFailure(result);
  return result.data;
}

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
    queryFn: async ({ pageParam }): Promise<PhotoList> =>
      unwrap(await listPhotos(tripId, pageParam)),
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
