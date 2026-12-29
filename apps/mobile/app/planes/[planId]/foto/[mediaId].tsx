import { useLocalSearchParams } from "expo-router";
import { PlanViewerScreen } from "../../../../src/features/planes";

// Pública: el visor de una foto o un vídeo del plan.
export default function Route() {
  const { planId, mediaId } = useLocalSearchParams<{ planId: string; mediaId: string }>();
  return <PlanViewerScreen planId={planId} mediaId={mediaId} />;
}
