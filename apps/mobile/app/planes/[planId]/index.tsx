import { useLocalSearchParams } from "expo-router";
import { PlanRating, PlanReviews } from "../../../src/features/comunidad";
import { useToggleSavedPlan } from "../../../src/features/guardados";
import { PlanScreen } from "../../../src/features/planes";

// Pública: leer un plan no necesita cuenta. Guardarlo es de `guardados` y su nota y sus reseñas, de
// `comunidad`: se le pasan desde aquí.
export default function Route() {
  const { planId } = useLocalSearchParams<{ planId: string }>();
  const { mutateAsync } = useToggleSavedPlan(planId);
  return (
    <PlanScreen
      planId={planId}
      onSetSaved={mutateAsync}
      rating={<PlanRating planId={planId} />}
      reviews={<PlanReviews planId={planId} />}
    />
  );
}
