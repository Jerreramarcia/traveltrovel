import {
  type QueryClient,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useEffect } from "react";
import type { ApiResult } from "../../lib/apiResult";
import { useSession } from "../identidad";
import { planKey } from "../planes";
import { ApiFailure } from "../viajes";
import {
  createReport,
  createReview,
  type CreateReportInput,
  type CreateReviewInput,
  createStopNotice,
  type CreatorPage,
  type CreatorRef,
  deleteReview,
  getCreatorPage,
  getModerationQueue,
  getPublicList,
  hideCreator,
  type HiddenCreator,
  listHiddenCreators,
  listReviews,
  moderate,
  type ModerateInput,
  type ModerationQueue,
  type PublicList,
  type Report,
  type Review,
  type ReviewContent,
  type ReviewFilter,
  type ReviewList,
  type StopNotice,
  type StopNoticeInput,
  unhideCreator,
  updateReview,
} from "./api";

// Lo de comunidad, por cuenta: las claves llevan a quién se piden (el perfil o «guest»), porque con
// sesión la API añade lo mío (`mine`, `permission`, `hiddenByMe`). `ComunidadCacheReset` lo olvida
// al cambiar de cuenta.

export const COMUNIDAD_ROOT = "comunidad";
export const reviewsKey = (owner: string, planId: string, filter: ReviewFilter) =>
  [COMUNIDAD_ROOT, owner, "resenas", planId, filter] as const;
export const hiddenCreatorsKey = (owner: string) => [COMUNIDAD_ROOT, owner, "ocultos"] as const;
export const creatorKey = (owner: string, ref: CreatorRef) =>
  [
    COMUNIDAD_ROOT,
    owner,
    "creador",
    "username" in ref ? `@${ref.username}` : ref.profileId,
  ] as const;
export const moderationQueueKey = (owner: string) => [COMUNIDAD_ROOT, owner, "bandeja"] as const;
export const publicListKey = (owner: string, listId: string) =>
  [COMUNIDAD_ROOT, owner, "lista", listId] as const;

/** El dato de un resultado, o lanza `ApiFailure` con su estado. */
export function unwrap<T>(result: ApiResult<T>): T {
  if (!result.ok) throw new ApiFailure(result);
  return result.data;
}

function useOwner() {
  const { status, session } = useSession();
  return {
    ready: status !== "loading",
    signedIn: status === "signedIn",
    owner: session?.user.id ?? "guest",
  };
}

/**
 * Tras escribir, borrar o editar una reseña: las reseñas del plan, su ficha, las tarjetas de
 * Descubrir y Buscar (llevan la nota) y las páginas de creador (su valoración).
 */
async function refreshPlan(queryClient: QueryClient, owner: string, planId: string) {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: [COMUNIDAD_ROOT, owner, "resenas", planId] }),
    queryClient.invalidateQueries({ queryKey: [COMUNIDAD_ROOT, owner, "creador"] }),
    queryClient.invalidateQueries({ queryKey: planKey(owner, planId) }),
    queryClient.invalidateQueries({ queryKey: ["planes", owner, "lista"] }),
  ]);
}

/** Las reseñas de un plan («Todas» o «Con fotos»), con la nota y si puedo reseñar. Sin sesión, también. */
export function useReviews(planId: string, filter: ReviewFilter = "all") {
  const { ready, owner } = useOwner();
  const result = useInfiniteQuery({
    queryKey: reviewsKey(owner, planId, filter),
    enabled: ready,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }): Promise<ReviewList> =>
      unwrap(await listReviews(planId, filter, pageParam)),
    getNextPageParam: (last) => last.nextCursor,
  });
  const first = result.data?.pages[0];
  return {
    ...result,
    reviews: result.data?.pages.flatMap((page) => page.reviews),
    summary: first?.summary,
    permission: first?.permission,
  };
}

/**
 * Una reseña del plan por su id (la mía al editarla, la de unas fotos en el visor): no hay ruta de
 * una sola, así que se buscan en las páginas de «Todas» y se piden las siguientes hasta dar con ella.
 * `searching` mientras puede estar en una página que aún no ha llegado. Si una página falla se deja
 * de buscar (si no, se pediría otra vez sin fin): `failed`, y `retry` pide otra vez lo que falló.
 */
export function useReview(planId: string, reviewId: string) {
  const query = useReviews(planId);
  const review = query.reviews?.find((one) => one.id === reviewId);
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage, refetch } = query;
  const more =
    review === undefined && query.data !== undefined && hasNextPage && !isFetchNextPageError;
  useEffect(() => {
    if (more && !isFetchingNextPage) void fetchNextPage();
  }, [more, isFetchingNextPage, fetchNextPage]);
  return {
    ...query,
    review,
    searching: review === undefined && (query.isPending || more || query.isFetching),
    failed: review === undefined && query.isError && !query.isFetching,
    retry: () => void (isFetchNextPageError ? fetchNextPage() : refetch()),
  };
}

/** Publica mi reseña del plan (con el viaje con el que lo usé). */
export function useCreateReview(planId: string) {
  const queryClient = useQueryClient();
  const { owner } = useOwner();
  return useMutation<Review, ApiFailure, CreateReviewInput>({
    mutationFn: async (input) => unwrap(await createReview(planId, input)),
    onSuccess: async () => {
      await refreshPlan(queryClient, owner, planId);
    },
  });
}

/** Edita mi reseña (no la de otro, ni una oculta: 404). */
export function useUpdateReview() {
  const queryClient = useQueryClient();
  const { owner } = useOwner();
  return useMutation<
    Review,
    ApiFailure,
    { reviewId: string; planId: string; content: ReviewContent }
  >({
    mutationFn: async ({ reviewId, content }) => unwrap(await updateReview(reviewId, content)),
    onSuccess: async (_review, { planId }) => {
      await refreshPlan(queryClient, owner, planId);
    },
  });
}

/** Borra mi reseña. */
export function useDeleteReview() {
  const queryClient = useQueryClient();
  const { owner } = useOwner();
  return useMutation<unknown, ApiFailure, { reviewId: string; planId: string }>({
    mutationFn: async ({ reviewId }) => {
      unwrap(await deleteReview(reviewId));
    },
    onSuccess: async (_data, { planId }) => {
      await refreshPlan(queryClient, owner, planId);
    },
  });
}

/** Los creadores que he ocultado (Ajustes › Privacidad › «Creadores ocultos»). */
export function useHiddenCreators() {
  const { signedIn, owner } = useOwner();
  return useQuery({
    queryKey: hiddenCreatorsKey(owner),
    enabled: signedIn,
    queryFn: async (): Promise<HiddenCreator[]> => unwrap(await listHiddenCreators()).creators,
  });
}

/**
 * «Dejar de ver planes de X» (`hidden: true`) o «Volver a ver sus planes» (`false`). Cambia lo que
 * sale en Descubrir y Buscar, las reseñas y las páginas de creador: se vuelven a pedir.
 */
export function useToggleHiddenCreator() {
  const queryClient = useQueryClient();
  const { owner } = useOwner();
  return useMutation<unknown, ApiFailure, { profileId: string; hidden: boolean }>({
    mutationFn: async ({ profileId, hidden }) => {
      unwrap(hidden ? await hideCreator(profileId) : await unhideCreator(profileId));
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: [COMUNIDAD_ROOT, owner] }),
        queryClient.invalidateQueries({ queryKey: ["planes", owner, "lista"] }),
      ]);
    },
  });
}

/** La página de un creador, por id o por `@usuario`. Sin sesión, también. */
export function useCreatorPage(ref: CreatorRef) {
  const { ready, owner } = useOwner();
  return useQuery({
    queryKey: creatorKey(owner, ref),
    enabled: ready,
    queryFn: async (): Promise<CreatorPage> => unwrap(await getCreatorPage(ref)),
  });
}

/** Denuncia algo. Repetirla devuelve la misma denuncia. */
export function useReport() {
  return useMutation<Report, ApiFailure, CreateReportInput>({
    mutationFn: async (input) => unwrap(await createReport(input)),
  });
}

/** «Avisar de un cambio» en una parada de un plan con el que viajé. */
export function useStopNotice() {
  return useMutation<StopNotice, ApiFailure, { planId: string; stopId: string } & StopNoticeInput>({
    mutationFn: async ({ planId, stopId, ...input }) =>
      unwrap(await createStopNotice(planId, stopId, input)),
  });
}

/** La bandeja de moderación, todas las páginas pedidas juntas. Solo revisoras. */
export function useModerationQueue() {
  const { signedIn, owner } = useOwner();
  const result = useInfiniteQuery({
    queryKey: moderationQueueKey(owner),
    enabled: signedIn,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }): Promise<ModerationQueue> =>
      unwrap(await getModerationQueue(pageParam)),
    getNextPageParam: (last) => last.nextCursor,
  });
  return { ...result, items: result.data?.pages.flatMap((page) => page.items) };
}

/**
 * Decide sobre lo denunciado («Ocultar», «Descartar» o «Quitar la insignia»): la bandeja, lo de
 * comunidad y los planes se vuelven a pedir (lo oculto deja de salir).
 */
export function useModerate() {
  const queryClient = useQueryClient();
  const { owner } = useOwner();
  return useMutation<unknown, ApiFailure, { targetKey: string } & ModerateInput>({
    mutationFn: async ({ targetKey, ...input }) => {
      unwrap(await moderate(targetKey, input));
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: [COMUNIDAD_ROOT, owner] }),
        queryClient.invalidateQueries({ queryKey: ["planes", owner] }),
      ]);
    },
  });
}

/** Una lista pública por su enlace. Sin sesión, también. */
export function usePublicList(listId: string) {
  const { ready, owner } = useOwner();
  return useQuery({
    queryKey: publicListKey(owner, listId),
    enabled: ready,
    queryFn: async (): Promise<PublicList> => unwrap(await getPublicList(listId)),
  });
}
