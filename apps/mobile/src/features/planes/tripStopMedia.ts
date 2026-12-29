import { useQueries } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { PlanStopMedia } from "../medios";
import { useSession } from "../identidad";
import { getPlan } from "./api";
import { planKey, unwrapPlan } from "./hooks";
import { findPlanStop, monthName, orderedMedia, viewerMedia } from "./planMedia";

/**
 * Una parada del viaje copiada de la parada `planStopId` de un plan: su linaje (el mismo en todas
 * las versiones del plan) o, en viajes hechos antes del linaje, el id de la parada en esa versión.
 */
export type CopiedStop = { stopId: string; planId: string; planStopId: string };

/**
 * Lo que sus planes de origen añaden a las paradas copiadas de un viaje: las fotos y vídeos de esa
 * parada (públicos) y el consejo del autor, por id de parada del viaje. Un plan que ya no se puede
 * ver no añade nada.
 */
export function usePlanStopMedia(
  stops: readonly CopiedStop[],
): Record<string, PlanStopMedia | undefined> {
  const { t } = useTranslation();
  const { status, session } = useSession();
  const owner = session?.user.id ?? "guest";
  const planIds = [...new Set(stops.map((stop) => stop.planId))];
  const plans = useQueries({
    queries: planIds.map((planId) => ({
      queryKey: planKey(owner, planId),
      enabled: status !== "loading",
      queryFn: async () => unwrapPlan(await getPlan(planId)),
    })),
  });
  const result: Record<string, PlanStopMedia | undefined> = {};
  for (const copied of stops) {
    const plan = plans[planIds.indexOf(copied.planId)]?.data;
    if (plan === undefined) continue;
    const month = monthName(plan.checkedOn);
    const name = plan.author.name;
    // Por el id exacto o por linaje: así una versión nueva del plan no la deja sin nada.
    const stop = findPlanStop(plan, copied.planStopId)?.stop;
    const media = orderedMedia(plan)
      .filter((item) => stop !== undefined && item.stop?.id === stop.id)
      .map(({ media: one }) => {
        const video = one.kind === "video";
        return {
          ...viewerMedia(plan.id, one),
          byline:
            month === null
              ? t(video ? "planes.viewer.videoBy" : "planes.viewer.by", { name })
              : t(video ? "planes.viewer.videoByMonth" : "planes.viewer.byMonth", { name, month }),
        };
      });
    result[copied.stopId] = { media, tip: stop?.tip ?? null };
  }
  return result;
}
