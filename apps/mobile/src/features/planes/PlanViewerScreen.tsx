import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useGoBack } from "../../navigation/useGoBack";
import { MediaViewer } from "../medios";
import { StateScreen } from "../sistema";
import type { PlanDetail } from "./api";
import { monthName, orderedMedia, viewerMedia } from "./planMedia";
import { WithPlan } from "./WithPlan";

/**
 * Visor de las fotos y vídeos de un plan (boceto VisorFoto): pantalla completa, de uno a otro en el
 * orden del itinerario, con la posición («3 / 14 · Día 1»), la parada, «Foto de <autor del plan> ·
 * <mes>» y «Ver el lugar». «Denunciar foto» y «Compartir» del boceto son de otra fase. Pública.
 */
export function PlanViewerScreen({ planId, mediaId }: { planId: string; mediaId: string }) {
  return <WithPlan planId={planId}>{(plan) => <Viewer plan={plan} mediaId={mediaId} />}</WithPlan>;
}

function Viewer({ plan, mediaId }: { plan: PlanDetail; mediaId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const goBack = useGoBack(`/planes/${plan.id}/galeria`);
  const items = orderedMedia(plan);
  const start = items.findIndex((item) => item.media.id === mediaId);
  if (start === -1) {
    return (
      <StateScreen
        kind="error"
        title={t("planes.viewer.goneTitle")}
        message={t("planes.viewer.goneBody")}
        primary={{ label: t("planes.viewer.toGallery"), onPress: goBack }}
      />
    );
  }
  const month = monthName(plan.checkedOn);
  return (
    <MediaViewer
      media={items.map((item) => viewerMedia(plan.id, item.media))}
      start={start}
      onClose={goBack}
      position={(index) => {
        const day = items[index]?.day?.day;
        return day === undefined
          ? t("planes.viewer.position", { index: index + 1, total: items.length })
          : t("planes.viewer.positionDay", { index: index + 1, total: items.length, day });
      }}
      title={(index) => items[index]?.stop?.name}
      byline={(index) => {
        const name = plan.author.name;
        if (items[index]?.media.kind === "video") {
          return month === null
            ? t("planes.viewer.videoBy", { name })
            : t("planes.viewer.videoByMonth", { name, month });
        }
        return month === null
          ? t("planes.viewer.by", { name })
          : t("planes.viewer.byMonth", { name, month });
      }}
      onViewPlace={(index) => {
        const stop = items[index]?.stop;
        if (stop !== null && stop !== undefined)
          router.push(`/planes/${plan.id}/parada/${stop.id}`);
      }}
    />
  );
}
