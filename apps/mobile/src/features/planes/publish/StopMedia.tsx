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
import { ApiFailure, type Trip, useTrip, WithTrip } from "../../viajes";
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
  /**
   * El viaje del plan; `null` si ya no existe o ya no se puede leer: entonces solo están las fotos
   * que el plan ya tenía (las publicadas y las difuminadas), sin candidatas del viaje ni subidas.
   */
  tripId: string | null;
  /** El viaje, si se puede leer. */
  trip: Trip | null;
  /** Dónde subir lo de la galería; `null` si la parada ya no está así en el viaje (o no hay viaje). */
  placement: StopPlacement | null;
  /** Fotos y vídeos ya subidos del viaje colocados en esta parada. */
  candidates: { id: string; kind: "photo" | "video"; private: boolean }[];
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
  const planOnly = usePlanOnly();
  return (
    <WithDraft planId={planId}>
      {(draft, tools) => {
        const tripId = plans.data?.find((plan) => plan.id === planId)?.sourceTripId;
        const found = findDraftStop(draft, stopId);
        if (plans.data === undefined && !plans.isError) return <StateScreen kind="loading" />;
        if (tripId === undefined || found === null) {
          return (
            <StateScreen
              kind="error"
              title={t("planes.publish.notFoundTitle")}
              message={t("planes.publish.notFoundBody")}
              primary={{ label: t("state.retry"), onPress: () => void plans.refetch() }}
            />
          );
        }
        const withoutTrip = () =>
          children({
            draft,
            tools,
            ...found,
            tripId: null,
            trip: null,
            ...planOnly(planId, draft),
          });
        if (tripId === null) return withoutTrip();
        return (
          <TripOrGone tripId={tripId} gone={withoutTrip}>
            {(trip) => (
              <Loaded trip={trip} planId={planId} stopId={stopId}>
                {(extra) => children({ draft, tools, ...found, tripId, trip, ...extra(draft) })}
              </Loaded>
            )}
          </TripOrGone>
        );
      }}
    </WithDraft>
  );
}

type Extra = Pick<StopContext, "placement" | "candidates" | "media">;

/**
 * Las del plan (las que ya publicó y las difuminadas) se pintan desde el plan. Las que vienen del
 * viaje dicen si son vídeo y cuánto duran (`tripCopies`).
 */
function planMedia(planId: string, draft: Draft, mediaId: string, headers: Record<string, string>) {
  const copy = draft.tripCopies?.find((one) => one.mediaId === mediaId);
  const source = { uri: planMediaUri(planId, mediaId, "miniatura"), headers };
  return copy?.kind === "video"
    ? { id: mediaId, kind: "video" as const, durationSeconds: copy.durationSeconds ?? 0, source }
    : { id: mediaId, kind: "photo" as const, source };
}

/**
 * Cómo se pinta lo elegido en un borrador, en miniatura o a tamaño de ficha: las del plan desde el
 * plan y las del viaje desde el viaje (sin él, de estas solo queda el hueco).
 */
export function draftMedia(
  planId: string,
  draft: Draft,
  tripId: string | null,
  stops: StopMedia[],
  headers: Record<string, string>,
) {
  const videos = new Map(stops.flatMap((one) => one.videos).map((v) => [v.id, v]));
  return ({ kind, mediaId }: Item["source"], size: "thumb" | "full"): MediaItem => {
    if (kind === "plan") {
      const thumb = planMedia(planId, draft, mediaId, headers);
      return size === "thumb" || thumb.kind === "video"
        ? thumb
        : { ...thumb, source: { uri: planMediaUri(planId, mediaId, "imagen"), headers } };
    }
    const video = videos.get(mediaId);
    if (video !== undefined) {
      return {
        id: mediaId,
        kind: "video",
        durationSeconds: video.durationSeconds,
        source: tripId === null ? null : { uri: videoPosterUri(tripId, mediaId), headers },
      };
    }
    const variant = size === "thumb" ? "thumb" : "image";
    return {
      id: mediaId,
      kind: "photo",
      source: tripId === null ? null : { uri: photoUri(tripId, mediaId, variant), headers },
    };
  };
}

/** Sin el viaje: solo lo que el plan ya tiene, sin dónde subir ni candidatas. */
function usePlanOnly() {
  const { session } = useSession();
  const headers = { Authorization: `Bearer ${session?.accessToken ?? ""}` };
  return (planId: string, draft: Draft): Extra => ({
    placement: null,
    candidates: [],
    media: ({ mediaId }) => planMedia(planId, draft, mediaId, headers),
  });
}

/**
 * El viaje, o `gone` si ya no existe (404) o ya no se puede leer (403): así un plan publicado
 * sigue pudiendo sacar versiones nuevas con lo que ya tenía.
 */
function TripOrGone({
  tripId,
  gone,
  children,
}: {
  tripId: string;
  gone: () => React.ReactNode;
  children: (trip: Trip) => React.ReactNode;
}) {
  const query = useTrip(tripId);
  const lost =
    query.data === undefined &&
    query.error instanceof ApiFailure &&
    (query.error.status === 404 || query.error.status === 403);
  if (lost) return <>{gone()}</>;
  return <WithTrip tripId={tripId}>{children}</WithTrip>;
}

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
  const mediaOf = (draft: Draft) => {
    const media = draftMedia(planId, draft, trip.id, stops, headers);
    return (source: Item["source"]) => media(source, "thumb");
  };
  return (
    <>
      {children((draft) => {
        const placement = tripStopOf(draft, trip, stopId);
        const own = stops.find((one) => one.stopId === placement?.stopId);
        return {
          placement,
          media: mediaOf(draft),
          candidates: [
            ...(own?.photos ?? []).map((p) => ({
              id: p.id,
              kind: "photo" as const,
              private: p.private,
            })),
            ...(own?.videos ?? [])
              .filter((v) => v.ready)
              .map((v) => ({ id: v.id, kind: "video" as const, private: v.private })),
          ],
        };
      })}
    </>
  );
}
