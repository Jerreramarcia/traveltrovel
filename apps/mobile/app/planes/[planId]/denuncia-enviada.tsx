import { Redirect, useLocalSearchParams } from "expo-router";
import { isReportTarget, ReportSentScreen } from "../../../src/features/comunidad";
import { SessionGuard } from "../../../src/features/identidad";

// Privada: Denuncia enviada, que ocupa el sitio de Denunciar (`?target=…&id=…`, los mismos).
export default function Route() {
  const { planId, target, id } = useLocalSearchParams<{
    planId: string;
    target?: string;
    id?: string;
  }>();
  if (!isReportTarget(target) || id === undefined) return <Redirect href="/descubrir" />;
  return (
    <SessionGuard redirectTo="/descubrir">
      <ReportSentScreen planId={target === "list" ? null : planId} target={target} targetId={id} />
    </SessionGuard>
  );
}
