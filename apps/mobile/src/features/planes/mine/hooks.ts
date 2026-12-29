import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { ApiResult } from "../../../lib/apiResult";
import { useSession } from "../../identidad";
import { useStoreDraft } from "../publish/hooks";
import { deletePlan, hidePlan, showPlan, startNewVersion } from "../publish/api";

/**
 * Las acciones sobre un plan mío. Mientras una está en marcha `busy` no deja lanzar otra;
 * `failed` es el estado del último fallo (0 sin conexión). Tras cada una se vuelve a pedir lo que
 * enseña el plan.
 */
export function usePlanActions(planId: string) {
  const { session } = useSession();
  const owner = session?.user.id ?? "guest";
  const queryClient = useQueryClient();
  const store = useStoreDraft();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<number | null>(null);

  const refresh = async () => {
    await queryClient.invalidateQueries({
      queryKey: ["planes", owner],
      // El borrador no: quien lo cambia ya deja el nuevo en la caché.
      predicate: (query) => query.queryKey[2] !== "borrador",
    });
  };

  const run = async <T>(action: () => Promise<ApiResult<T>>): Promise<ApiResult<T>> => {
    setBusy(true);
    setFailed(null);
    const result = await action();
    if (result.ok) await refresh();
    else setFailed(result.status);
    setBusy(false);
    return result;
  };

  return {
    busy,
    failed,
    hide: () => run(() => hidePlan(planId)),
    show: () => run(() => showPlan(planId)),
    remove: () =>
      run(async () => {
        const result = await deletePlan(planId);
        if (result.ok) {
          queryClient.removeQueries({ queryKey: ["planes", owner, "borrador", planId] });
        }
        return result;
      }),
    newVersion: () =>
      run(async () => {
        const result = await startNewVersion(planId);
        if (result.ok) store(result.data);
        return result;
      }),
  };
}
