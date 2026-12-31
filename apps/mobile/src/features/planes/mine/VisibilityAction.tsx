import { useTranslation } from "react-i18next";
import { TextAction } from "../../../ui";
import { useIsOnline } from "../../sinconexion";
import type { MyPlan } from "../publish/api";
import { usePlanActions } from "./hooks";
import { ActionError } from "./parts";

/**
 * «Ocultar» un plan publicado o «Mostrar» el que está oculto. Uno retirado por moderación no tiene
 * ninguna: solo vuelve con una versión nueva aprobada.
 */
export function VisibilityAction({ plan }: { plan: MyPlan }) {
  const { t } = useTranslation();
  const online = useIsOnline();
  const actions = usePlanActions(plan.id);
  const hidden = plan.status === "hidden";
  if (plan.status === "removed") return null;
  return (
    <>
      <ActionError status={actions.failed} />
      <TextAction
        block
        size="label"
        tone="muted"
        label={t(hidden ? "planes.mine.version.show" : "planes.mine.version.hide")}
        disabled={!online || actions.busy}
        onPress={() => void (hidden ? actions.show() : actions.hide())}
      />
    </>
  );
}
