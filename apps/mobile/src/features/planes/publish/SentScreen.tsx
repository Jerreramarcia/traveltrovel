import { Button } from "@app/ui";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { AuthScreen } from "../../../ui";
import { useMyPlans } from "./hooks";

/** «Enviado a revisión» (boceto ExitoRevision). */
export function SentScreen({ planId }: { planId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const title = useMyPlans().data?.find((plan) => plan.id === planId)?.title;
  const toMine = () => {
    router.dismissTo("/mis-planes");
  };
  return (
    <AuthScreen
      label={t("planes.publish.sent.label")}
      title={t("planes.publish.sent.title")}
      subtitle={
        title === undefined
          ? t("planes.publish.sent.bodyNoTitle")
          : t("planes.publish.sent.body", { title })
      }
      badge="clock"
      badgeTone="warning"
      onBack={toMine}
      footer={<Button label={t("planes.publish.sent.toMyPlans")} onPress={toMine} />}
    />
  );
}
