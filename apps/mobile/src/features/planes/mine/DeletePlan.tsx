import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { TextAction } from "../../../ui";
import { NeedsNetwork, useIsOnline } from "../../sinconexion";
import { Confirm } from "../publish/Confirm";
import { usePlanActions } from "./hooks";
import { ActionError } from "./parts";

/** «Eliminar plan», solo para uno que nunca se publicó. Vuelve a «Mis planes». */
export function DeletePlan({ planId }: { planId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const online = useIsOnline();
  const actions = usePlanActions(planId);
  const [asking, setAsking] = useState(false);
  const remove = async () => {
    const result = await actions.remove();
    if (result.ok) router.dismissTo("/mis-planes");
  };
  return asking ? (
    <>
      <Confirm
        title={t("planes.mine.deleteTitle")}
        body={t("planes.mine.deleteBody")}
        confirm={t("planes.mine.deleteConfirm")}
        disabled={!online || actions.busy}
        onConfirm={() => void remove()}
        onCancel={() => {
          setAsking(false);
        }}
      />
      <NeedsNetwork />
      <ActionError status={actions.failed} />
    </>
  ) : (
    <TextAction
      block
      size="label"
      tone="muted"
      label={t("planes.mine.delete")}
      onPress={() => {
        setAsking(true);
      }}
    />
  );
}
