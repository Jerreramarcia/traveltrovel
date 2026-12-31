import type { ViewerMedia } from "../medios";
import type { ReviewPhotos } from "../planes";
import { reviewPhotoUri } from "./api";
import { reviewMonth } from "./dates";
import { useReview } from "./hooks";

/**
 * Las fotos de una reseña para el visor del plan (`planes` no importa `comunidad`: se las pasa la
 * ruta), con quién la escribió y el mes de su viaje. Públicas: sin sesión.
 */
export function useReviewPhotos(planId: string, reviewId: string): ReviewPhotos {
  const { review, searching } = useReview(planId, reviewId);
  const media: ViewerMedia[] = (review?.media ?? []).map((photo) => ({
    id: photo.id,
    kind: "photo",
    source: { uri: reviewPhotoUri(reviewId, photo.id, "preview") },
    image: { uri: reviewPhotoUri(reviewId, photo.id, "main") },
  }));
  return {
    loading: searching,
    author: review?.author.name ?? null,
    month: review === undefined ? null : reviewMonth(review.tripMonth),
    media,
  };
}
