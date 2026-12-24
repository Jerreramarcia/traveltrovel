import { useLocalSearchParams } from "expo-router";
import { PlanGalleryScreen } from "../../../src/features/planes";

// Pública. `?vista=` es `dia` (por defecto), `lugar` o `videos`; con `lugar`, `?parada=` abre la
// galería de esa parada.
export default function Route() {
  const { planId, vista, parada } = useLocalSearchParams<{
    planId: string;
    vista?: string;
    parada?: string;
  }>();
  const view = vista === "lugar" || vista === "videos" ? vista : "dia";
  return (
    <PlanGalleryScreen
      planId={planId}
      view={view}
      {...(parada === undefined ? {} : { stopId: parada })}
    />
  );
}
