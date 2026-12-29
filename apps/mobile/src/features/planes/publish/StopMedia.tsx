import { useTranslation } from "react-i18next";
import { StateScreen } from "../../sistema";
import { planMediaUri } from "../api";
import { useSession } from "../../identidad";
import {
  type MediaItem,
  photoUri,
  type StopMedia,
  type StopPlacement,
  useStopMedia,
  videoPosterUri,
} from "../../medios";
import { type Trip, WithTrip } from "../../viajes";
import { findDraftStop, type Item, tripStopOf } from "./album";
import type { Draft, DraftStop } from "./api";
import { useMyPlans } from "./hooks";
import { type DraftTools, WithDraft } from "./parts";

export type StopContext = {
  draft: Draft;
  tools: DraftTools;
  stop: DraftStop;
  day: number;
  number: number;
  tripId: string;
  /** Dónde subir lo de la galería; `null` si la parada ya no está así en el viaje. */
  placement: StopPlacement | null;
  /** Fotos y vídeos ya subidos del viaje colocados en esta parada. */
  candidates: { id: string; kind: "photo" | "video" }[];
  /** Cómo se pinta un elegido (o un candidato). */
  media: (source: Item["source"]) => MediaItem;
};

/** Pinta `children` con el borrador, la parada, su viaje y sus fotos y vídeos. */
export function WithStopMedia({
  planId,
  stopId,
  children,
}: {
  planId: string;
  stopId: string;
  children: (context: StopContext) => React.ReactNode;
}) {
  const { t } = useTranslation();
  const plans = useMyPlans();
  return (
    <WithDraft planId={planId}>
      {(draft, tools) => {
        const tripId = plans.data?.find((plan) => plan.id === planId)?.sourceTripId;
        const found = findDraftStop(draft, stopId);
        if (plans.data === undefined && !plans.isError) return <StateScreen kind="loading" />;
        if (tripId === undefined || tripId === null || found === null) {
          return (
            <StateScreen
              kind="error"
              title={t("planes.publish.notFoundTitle")}
              message={t("planes.publish.notFoundBody")}
              primary={{ label: t("state.retry"), onPress: () => void plans.refetch() }}
            />
          );
        }
        return (
          <WithTrip tripId={tripId}>
            {(trip) => (
              <Loaded trip={trip} planId={planId} stopId={stopId}>
                {(extra) => children({ draft, tools, ...found, tripId, ...extra(draft) })}
              </Loaded>
            )}
          </WithTrip>
        );
      }}
    </WithDraft>
  );
}

type Extra = Pick<StopContext, "placement" | "candidates" | "media">;

function Loaded({
  trip,
  planId,
  stopId,
  children,
}: {
  trip: Trip;
  planId: string;
  stopId: string;
  children: (extra: (draft: Draft) => Extra) => React.ReactNode;
}) {
  const { t } = useTranslation();
  const query = useStopMedia(trip.id);
  const { session } = useSession();
  if (query.data === undefined) {
    return query.isError ? (
      <StateScreen
        kind="error"
        primary={{ label: t("state.retry"), onPress: () => void query.refetch() }}
      />
    ) : (
      <StateScreen kind="loading" />
    );
  }
  const headers = { Authorization: `Bearer ${session?.accessToken ?? ""}` };
  const stops: StopMedia[] = query.data;
  const videos = new Map(stops.flatMap((one) => one.videos).map((v) => [v.id, v]));
  const media = ({ kind, mediaId }: Item["source"]): MediaItem => {
    const video = videos.get(mediaId);
    if (kind === "plan") {
      return {
        id: mediaId,
        kind: "photo",
        source: { uri: planMediaUri(planId, mediaId, "miniatura"), headers },
      };
    }
    return video === undefined
      ? {
          id: mediaId,
          kind: "photo",
          source: { uri: photoUri(trip.id, mediaId, "thumb"), headers },
        }
      : {
          id: mediaId,
          kind: "video",
          durationSeconds: video.durationSeconds,
          source: { uri: videoPosterUri(trip.id, mediaId), headers },
        };
  };
  return (
    <>
      {children((draft) => {
        const placement = tripStopOf(draft, trip, stopId);
        const own = stops.find((one) => one.stopId === placement?.stopId);
        return {
          placement,
          media,
          candidates: [
            ...(own?.photos ?? []).map((p) => ({ id: p.id, kind: "photo" as const })),
            ...(own?.videos ?? [])
              .filter((v) => v.ready)
              .map((v) => ({ id: v.id, kind: "video" as const })),
          ],
        };
      })}
    </>
  );
}
