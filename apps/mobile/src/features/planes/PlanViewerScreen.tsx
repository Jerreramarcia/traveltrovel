import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useGoBack } from "../../navigation/useGoBack";
import { MediaViewer, type ViewerMedia } from "../medios";
import { StateScreen } from "../sistema";
import type { PlanDetail } from "./api";
import { monthName, orderedMedia, viewerMedia } from "./planMedia";
import { needAccountHref, reportHref } from "./planParts";
import { useIsGuest } from "./useIsGuest";
import { useIsMine } from "./useIsMine";
import { WithPlan } from "./WithPlan";

/**
 * Visor de las fotos y vídeos de un plan (boceto VisorFoto): pantalla completa, de uno a otro en el
 * orden del itinerario, con la posición («3 / 14 · Día 1»), la parada, «Foto de <autor del plan> ·
 * <mes>», «Ver el lugar» y «Denunciar foto» (no en mis planes; sin cuenta, lleva a «Crea tu cuenta»).
 * Con `review`, las fotos de una reseña del plan: «Foto de <quien la escribió> · <mes del viaje>»,
 * sin parada ni «Denunciar foto» (la reseña, con sus fotos, se denuncia desde su menú). «Compartir»
 * del boceto es de otra fase. Pública.
 */
export function PlanViewerScreen({
  planId,
  mediaId,
  review,
}: {
  planId: string;
  mediaId: string;
  review?: ReviewPhotos;
}) {
  return (
    <WithPlan planId={planId}>
      {(plan) =>
        review === undefined ? (
          <Viewer plan={plan} mediaId={mediaId} />
        ) : (
          <ReviewViewer plan={plan} mediaId={mediaId} review={review} />
        )
      }
    </WithPlan>
  );
}

/** Las fotos de una reseña: las pone la ruta, porque `planes` no importa `comunidad`. */
export type ReviewPhotos = {
  /** Aún se busca la reseña. */
  loading: boolean;
  author: string | null;
  /** «oct 2026»: el mes del viaje con el que se reseñó. */
  month: string | null;
  media: ViewerMedia[];
};

function ReviewViewer({
  plan,
  mediaId,
  review,
}: {
  plan: PlanDetail;
  mediaId: string;
  review: ReviewPhotos;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const reviewsHref = `/planes/${plan.id}/resenas` as const;
  const goBack = useGoBack(reviewsHref);
  if (review.loading) return <StateScreen kind="loading" />;
  const start = review.media.findIndex((item) => item.id === mediaId);
  const author = review.author;
  if (start === -1 || author === null) {
    return (
      <StateScreen
        kind="error"
        title={t("planes.viewer.goneTitle")}
        message={t("planes.viewer.reviewGoneBody")}
        primary={{
          label: t("planes.viewer.toReviews"),
          onPress: () => {
            router.replace(reviewsHref);
          },
        }}
      />
    );
  }
  const total = review.media.length;
  return (
    <MediaViewer
      media={review.media}
      start={start}
      onClose={goBack}
      position={(index) => t("planes.viewer.position", { index: index + 1, total })}
      title={() => undefined}
      byline={() =>
        review.month === null
          ? t("planes.viewer.by", { name: author })
          : t("planes.viewer.byMonth", { name: author, month: review.month })
      }
    />
  );
}

function Viewer({ plan, mediaId }: { plan: PlanDetail; mediaId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const guest = useIsGuest();
  const mine = useIsMine(plan.author.profileLink?.profileId);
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
      {...(mine !== false
        ? {}
        : {
            report: {
              label: t("planes.viewer.report"),
              onPress: (index: number) => {
                const shown = items[index]?.media.id;
                if (shown === undefined) return;
                router.push(
                  guest
                    ? needAccountHref(plan.id, "denunciar")
                    : reportHref(plan.id, "plan_media", shown),
                );
              },
            },
          })}
      onViewPlace={(index) => {
        const stop = items[index]?.stop;
        if (stop !== null && stop !== undefined)
          router.push(`/planes/${plan.id}/parada/${stop.id}`);
      }}
    />
  );
}
