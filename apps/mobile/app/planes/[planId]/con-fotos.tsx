import { useLocalSearchParams } from "expo-router";
import { PlanWithPhotosScreen } from "../../../src/features/planes";

// Pública: el itinerario del plan con el carrusel de fotos de cada parada.
export default function Route() {
  const { planId } = useLocalSearchParams<{ planId: string }>();
  return <PlanWithPhotosScreen planId={planId} />;
}
