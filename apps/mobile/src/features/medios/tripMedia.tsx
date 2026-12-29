import { useRouter } from "expo-router";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { Modal } from "react-native";
import { useRefetchOnFocus } from "../../lib/refresh";
import { useSession } from "../identidad";
import type { Photo } from "./api";
import { photoUri } from "./api";
import { MediaCarousel } from "./MediaCarousel";
import { MediaViewer, type ViewerMedia } from "./MediaViewer";
import { type TripVideo, useStopMedia, videoPosterUri, videoUri } from "./stopMedia";

/** Un medio de una parada del viaje (del grupo o del plan del que se copió) para carrusel y visor. */
export type TripMediaItem = ViewerMedia & { byline: string };

/** Lo que el plan del que se copió una parada le añade. */
export type PlanStopMedia = { media: TripMediaItem[]; tip: string | null };

type Headers = Record<string, string>;

/** Cabeceras de la sesión: las fotos y vídeos del viaje nunca son públicos. */
export function useMediaHeaders(): Headers {
  const { session } = useSession();
  return { Authorization: `Bearer ${session?.accessToken ?? ""}` };
}

/** Una foto del viaje para el carrusel y el visor. */
export function photoItem(photo: Pick<Photo, "id" | "tripId">, headers: Headers): ViewerMedia {
  const source = { uri: photoUri(photo.tripId, photo.id, "image"), headers };
  return { id: photo.id, kind: "photo", source, image: source };
}

/** Un vídeo del viaje para el carrusel y el visor. */
export function videoItem(
  video: Pick<TripVideo, "id" | "tripId" | "durationSeconds">,
  headers: Headers,
): ViewerMedia {
  const poster = { uri: videoPosterUri(video.tripId, video.id), headers };
  return {
    id: video.id,
    kind: "video",
    source: poster,
    image: null,
    durationSeconds: video.durationSeconds,
    video: { uri: videoUri(video.tripId, video.id), headers, poster },
  };
}

type Open = { items: TripMediaItem[]; start: number; title: string; stopId: string | null };

/** El visor a pantalla completa sobre la pantalla que lo abre (`element` se pinta en ella). */
export function useMediaViewer(tripId: string) {
  const { t } = useTranslation();
  const router = useRouter();
  const [open, setOpen] = useState<Open | null>(null);
  const close = () => {
    setOpen(null);
  };
  const element: ReactNode =
    open === null ? null : (
      <Modal visible animationType="fade" onRequestClose={close}>
        <MediaViewer
          media={open.items}
          start={open.start}
          onClose={close}
          position={(index) =>
            t("medios.viewer.position", { index: index + 1, total: open.items.length })
          }
          title={() => (open.title === "" ? undefined : open.title)}
          byline={(index) => open.items[index]?.byline ?? ""}
          {...(open.stopId === null
            ? {}
            : {
                onViewPlace: () => {
                  close();
                  router.push(`/viajes/${tripId}/parada/${String(open.stopId)}`);
                },
              })}
        />
      </Modal>
    );
  return { open: setOpen, element };
}

/** «Foto de Ana», «Vídeo de Ana». */
export function useByline() {
  const { t } = useTranslation();
  return (kind: "photo" | "video", name: string | null) =>
    name === null
      ? t(kind === "video" ? "medios.viewer.videoByGone" : "medios.viewer.byGone")
      : t(kind === "video" ? "medios.viewer.videoBy" : "medios.viewer.by", { name });
}

/**
 * Las fotos y vídeos de cada parada para el plan del viaje «Con fotos»: las del diario del grupo y,
 * si la parada se copió de un plan, las del plan (`plan`, que compone la ruta). Sirve a
 * `viajes`, que las recibe por prop. `viewer` se pinta en la pantalla.
 */
export function useTripStopMedia(
  tripId: string,
  stops: readonly { id: string; name: string }[],
  plan: Readonly<Record<string, PlanStopMedia | undefined>>,
) {
  const headers = useMediaHeaders();
  const byline = useByline();
  const { data: own, refetch } = useStopMedia(tripId);
  useRefetchOnFocus(() => refetch({ cancelRefetch: false }));
  const viewer = useMediaViewer(tripId);
  const mediaByStop = Object.fromEntries(
    stops.map((stop) => {
      const mine = own?.find((candidate) => candidate.stopId === stop.id);
      const items: TripMediaItem[] = [
        ...(mine?.photos ?? []).map((photo) => ({
          ...photoItem(photo, headers),
          byline: byline("photo", photo.uploadedBy?.name ?? null),
        })),
        ...(mine?.videos ?? [])
          .filter((video) => video.ready)
          .map((video) => ({
            ...videoItem(video, headers),
            byline: byline("video", video.uploadedBy?.name ?? null),
          })),
        ...(plan[stop.id]?.media ?? []),
      ];
      const videos = items.filter((item) => item.kind === "video").length;
      return [
        stop.id,
        {
          photos: items.length - videos,
          videos,
          tip: plan[stop.id]?.tip ?? null,
          render: (badge: ReactNode, height: number) => (
            <MediaCarousel
              media={items}
              height={height}
              badge={badge}
              onOpen={(_, start) => {
                viewer.open({ items, start, title: stop.name, stopId: stop.id });
              }}
            />
          ),
        },
      ] as const;
    }),
  );
  return { mediaByStop, viewer: viewer.element, refresh: refetch };
}
