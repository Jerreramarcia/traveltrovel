import { useLocalSearchParams } from "expo-router";
import { useReviewPhotos } from "../../../../src/features/comunidad";
import { PlanViewerScreen } from "../../../../src/features/planes";

// Pública: el visor de una foto o un vídeo del plan; con `resena`, el de las fotos de esa reseña
// (son de `comunidad`: se le pasan desde aquí).
export default function Route() {
  const { planId, mediaId, resena } = useLocalSearchParams<{
    planId: string;
    mediaId: string;
    resena?: string;
  }>();
  return resena === undefined ? (
    <PlanViewerScreen planId={planId} mediaId={mediaId} />
  ) : (
    <ReviewPhotos planId={planId} mediaId={mediaId} reviewId={resena} />
  );
}

function ReviewPhotos({
  planId,
  mediaId,
  reviewId,
}: {
  planId: string;
  mediaId: string;
  reviewId: string;
}) {
  const review = useReviewPhotos(planId, reviewId);
  return <PlanViewerScreen planId={planId} mediaId={mediaId} review={review} />;
}
