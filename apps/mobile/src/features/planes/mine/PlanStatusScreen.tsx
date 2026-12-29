import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useIsOnline } from "../../sinconexion";
import { StateScreen } from "../../sistema";
import type { MyPlan } from "../publish/api";
import { useMyPlans } from "../publish/hooks";
import { NewVersionScreen } from "./NewVersionScreen";
import { RejectedScreen } from "./RejectedScreen";

/** Uno de mis planes: rechazado, o su estado y lo que se puede hacer con él. */
export function PlanStatusScreen({ planId }: { planId: string }) {
  return (
    <WithMyPlan planId={planId}>
      {(plan) =>
        plan.rejection === null ? <NewVersionScreen plan={plan} /> : <RejectedScreen plan={plan} />
      }
    </WithMyPlan>
  );
}

/** Pinta `children` con mi plan, que sale de la lista (con su copia guardada si no hay red). */
export function WithMyPlan({
  planId,
  children,
}: {
  planId: string;
  children: (plan: MyPlan) => React.ReactNode;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const online = useIsOnline();
  const query = useMyPlans();
  const retry = { label: t("state.retry"), onPress: () => void query.refetch() };
  if (query.data === undefined) {
    if (!online) return <StateScreen kind="offline" primary={retry} />;
    return query.isError ? (
      <StateScreen kind="error" primary={retry} />
    ) : (
      <StateScreen kind="loading" />
    );
  }
  const plan = query.data.find((one) => one.id === planId);
  if (plan === undefined) {
    return (
      <StateScreen
        kind="error"
        title={t("planes.mine.notFoundTitle")}
        message={t("planes.mine.notFoundBody")}
        primary={{
          label: t("planes.publish.toMyPlans"),
          onPress: () => {
            router.dismissTo("/mis-planes");
          },
        }}
      />
    );
  }
  return <>{children(plan)}</>;
}
