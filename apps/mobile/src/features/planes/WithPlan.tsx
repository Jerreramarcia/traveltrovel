import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useIsOnline } from "../sinconexion";
import { StateScreen } from "../sistema";
import { ApiFailure } from "../viajes";
import type { PlanDetail } from "./api";
import { usePlan } from "./hooks";

/**
 * Pinta `children` con el plan cargado; mientras carga o si falla, un estado a pantalla completa.
 * La ficha necesita conexión (como Descubrir): sin red y sin el plan, lo dice.
 */
export function WithPlan({
  planId,
  children,
}: {
  planId: string;
  children: (plan: PlanDetail) => ReactNode;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const online = useIsOnline();
  const query = usePlan(planId);
  if (query.data !== undefined) return <>{children(query.data)}</>;
  const retry = {
    label: t("state.retry"),
    onPress: () => {
      void query.refetch();
    },
  };
  if (!online) {
    return (
      <StateScreen
        kind="offline"
        title={t("planes.plan.needsNetworkTitle")}
        message={t("planes.plan.needsNetworkBody")}
        primary={retry}
      />
    );
  }
  if (query.isError) {
    const status = query.error instanceof ApiFailure ? query.error.status : 500;
    if (status === 404) {
      return (
        <StateScreen
          kind="error"
          title={t("planes.plan.notFoundTitle")}
          message={t("planes.plan.notFoundBody")}
          primary={{
            label: t("planes.plan.toDiscover"),
            onPress: () => {
              router.dismissTo("/descubrir");
            },
          }}
        />
      );
    }
    return <StateScreen kind={status === 0 ? "offline" : "error"} primary={retry} />;
  }
  return <StateScreen kind="loading" />;
}
