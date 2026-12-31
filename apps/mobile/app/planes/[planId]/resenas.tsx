import { useLocalSearchParams } from "expo-router";
import { ReviewsScreen } from "../../../src/features/comunidad";

// Pública: las reseñas de un plan se leen sin cuenta; escribir una la pide.
export default function Route() {
  const { planId } = useLocalSearchParams<{ planId: string }>();
  return <ReviewsScreen planId={planId} />;
}
