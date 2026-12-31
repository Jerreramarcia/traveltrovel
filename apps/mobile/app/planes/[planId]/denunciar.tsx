import { Redirect, useLocalSearchParams } from "expo-router";
import { isReportTarget, ReportScreen } from "../../../src/features/comunidad";

// Con cuenta (sin ella, la pantalla lleva a «Crea tu cuenta»): denunciar el plan, una de sus fotos
// o una de sus reseñas (`?target=plan|plan_media|review&id=<id>`). `target=list` también vale, sin
// plan, aunque las listas usan su propia ruta (`/listas/<id>/denunciar`). Sin cosa, a Descubrir.
export default function Route() {
  const { planId, target, id } = useLocalSearchParams<{
    planId: string;
    target?: string;
    id?: string;
  }>();
  if (!isReportTarget(target) || id === undefined) return <Redirect href="/descubrir" />;
  return <ReportScreen planId={target === "list" ? null : planId} target={target} targetId={id} />;
}
