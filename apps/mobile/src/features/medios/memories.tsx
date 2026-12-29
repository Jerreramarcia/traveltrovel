import type { paths } from "@app/contracts/client";
import { type InfiniteData, useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect } from "react";
import { getApiClient } from "../../lib/api";
import { guarded } from "../../lib/apiResult";
import { useSession } from "../identidad";
import { ApiFailure } from "../viajes";
import { photosKey } from "./usePhotos";

// Recuerdos y diario del viaje. Las llamadas no lanzan: devuelven `ApiResult`.

type Json<T> = T extends { content: { "application/json": infer B } } ? B : never;

const DIARY = "/v1/viajes/{tripId}/diario";
const MEMORIES = "/v1/viajes/{tripId}/recuerdos";
const MEMORY = "/v1/viajes/{tripId}/recuerdos/{memoryId}";

type DiaryList = Json<paths[typeof DIARY]["get"]["responses"][200]>;
export type DiaryEntry = DiaryList["entries"][number];
export type Memory = NonNullable<DiaryEntry["memory"]>;
export type DiaryMedia = DiaryEntry["media"][number];
export type MemoryCreate = NonNullable<
  paths[typeof MEMORIES]["post"]["requestBody"]
>["content"]["application/json"];
/** Lo que se manda de un recuerdo, sin su `id` (lo pone quien lo sube). */
export type MemoryInput = Omit<MemoryCreate, "id">;

/** Crea el recuerdo con su `id` del cliente: repetirlo igual no lo duplica. */
export const createMemory = async (tripId: string, body: MemoryCreate) =>
  await guarded(
    async () => await getApiClient().POST(MEMORIES, { params: { path: { tripId } }, body }),
  );

export type MemoryPatch = Partial<MemoryInput>;

export const updateMemory = async (tripId: string, memoryId: string, body: MemoryPatch) =>
  await guarded(
    async () =>
      await getApiClient().PATCH(MEMORY, { params: { path: { tripId, memoryId } }, body }),
  );

export const deleteMemory = async (tripId: string, memoryId: string) =>
  await guarded<undefined>(
    async () => await getApiClient().DELETE(MEMORY, { params: { path: { tripId, memoryId } } }),
  );

// Bajo la clave del álbum: lo que invalide las fotos del viaje invalida también el diario.
const diaryKey = (tripId: string) => [...photosKey(tripId), "diario"] as const;

/**
 * Borra un recuerdo con lo suyo. Si ya no estaba, cuenta como borrado. La tarjeta se quita al
 * momento y lo demás del viaje (álbum, vídeos, paradas) se vuelve a pedir.
 */
export function useDeleteMemory(tripId: string) {
  const queryClient = useQueryClient();
  return useCallback(
    async (memoryId: string) => {
      const result = await deleteMemory(tripId, memoryId);
      if (!result.ok && result.status !== 404) return false;
      queryClient.setQueryData<InfiniteData<DiaryList, string | null>>(
        diaryKey(tripId),
        (current) =>
          current && {
            ...current,
            pages: current.pages.map((page) => ({
              ...page,
              entries: page.entries.filter((entry) => entry.memory?.id !== memoryId),
            })),
          },
      );
      void queryClient.invalidateQueries({ queryKey: photosKey(tripId) });
      return true;
    },
    [queryClient, tripId],
  );
}

/**
 * El diario entero, página a página: en cuanto llega una se pide la siguiente hasta que no hay
 * cursor. `data` son las entradas de lo ya cargado.
 */
export function useDiary(tripId: string) {
  const { status } = useSession();
  const query = useInfiniteQuery({
    queryKey: diaryKey(tripId),
    enabled: status === "signedIn",
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }): Promise<DiaryList> => {
      const result = await guarded(
        async () =>
          await getApiClient().GET(DIARY, {
            params: {
              path: { tripId },
              query: pageParam === null ? {} : { cursor: pageParam },
            },
          }),
      );
      if (!result.ok) throw new ApiFailure(result);
      return result.data;
    },
    getNextPageParam: (last) => last.nextCursor,
    select: (data: InfiniteData<DiaryList, string | null>): DiaryEntry[] =>
      data.pages.flatMap((page) => page.entries),
  });
  const { hasNextPage, isFetchingNextPage, isError, fetchNextPage } = query;
  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage && !isError) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, isError, fetchNextPage]);
  return query;
}
