import {
  borderWidth,
  Button,
  colors,
  controlHeight,
  hitSlopTo44,
  Icon,
  iconSize,
  opacity,
  radius,
  spacing,
  typography,
} from "@app/ui";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { FieldError, QueryErrorCard } from "../../ui";
import { useIsOnline } from "../sinconexion";
import { formatDateRange, type Trip, TripBannerProvider, TripScreen, WithTrip } from "../viajes";
import { type Album, buildAlbum } from "./album";
import { PhotoSlot, PhotoThumb, shortDate } from "./parts";
import { pickFromGallery, setPickedPhotos } from "./pickedPhotos";
import { UploadsBanner } from "./queue/UploadsBanner";
import { canEditPhoto, canUploadPhotos } from "./roles";
import { VideoChip } from "./MediaTile";
import { StopPicker } from "./StopPicker";
import { videoPosterUri } from "./stopMedia";
import { useByline, useMediaHeaders, useMediaViewer, videoItem } from "./tripMedia";
import { photosKey } from "./usePhotos";
import { type TripMedia, useMoveMedia, useTripMedia } from "./useTripMedia";

/** Miniaturas por día; el título dice cuántas hay. */
const DAY_TILES = 4;
const UNPLACED_TILES = 3;

/**
 * «Fotos del viaje» (boceto FotosViaje): las fotos y vídeos juntos, un grupo por día y «Sin día»
 * con «Colocar». Lo de un recuerdo «Solo tú» lleva su candado. «Solo ver» no añade. Cuántos
 * viajeros las ven llega de la ruta: `medios` no conoce `grupo`.
 */
export function AlbumScreen({
  tripId,
  travelerCount,
}: {
  tripId: string;
  travelerCount: number | null;
}) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const banner = (
    <UploadsBanner
      tripId={tripId}
      onOpen={() => {
        router.push(`/viajes/${tripId}/subidas`);
      }}
    />
  );
  return (
    <WithTrip
      tripId={tripId}
      refreshable
      alsoRefresh={[
        async () => {
          await queryClient.refetchQueries({ queryKey: photosKey(tripId) });
        },
      ]}
    >
      {(trip) => (
        <TripBannerProvider value={banner}>
          <Screen trip={trip} travelerCount={travelerCount} />
        </TripBannerProvider>
      )}
    </WithTrip>
  );
}

function Screen({ trip, travelerCount }: { trip: Trip; travelerCount: number | null }) {
  const { t } = useTranslation();
  const router = useRouter();
  const { media, isLoading, error, refetch } = useTripMedia(trip.id);
  const viewer = useMediaViewer(trip.id);
  const add = async () => {
    const assets = await pickFromGallery();
    if (assets === null) return;
    setPickedPhotos(trip.id, assets);
    router.push(`/viajes/${trip.id}/fotos/elegir`);
  };
  return (
    <>
      <TripScreen
        label={`${trip.name} · ${formatDateRange(trip.startDate, trip.endDate).replace(/ \d{4}/g, "")}`}
        title={t("medios.album.title")}
        titleSize="largeTitle"
        gap={spacing.xs2}
        {...(canUploadPhotos(trip)
          ? {
              // Sin red también: lo elegido se queda en la cola de subidas.
              footer: (
                <View style={styles.footer}>
                  {travelerCount === null || travelerCount < 2 ? null : (
                    <NativeText style={styles.seenBy}>
                      {t("medios.album.seenBy", { count: travelerCount })}
                    </NativeText>
                  )}
                  <Button
                    label={t("medios.album.add")}
                    icon="plus"
                    onPress={() => {
                      void add();
                    }}
                  />
                </View>
              ),
            }
          : {})}
      >
        {error === null ? null : (
          <QueryErrorCard
            message={t("medios.album.error")}
            onRetry={() => {
              void refetch();
            }}
          />
        )}
        {media.length > 0 ? (
          <AlbumView trip={trip} album={buildAlbum(media, trip)} onPlayVideo={viewer.open} />
        ) : isLoading || error !== null ? null : (
          <View style={styles.empty}>
            <NativeText accessibilityRole="header" style={styles.emptyTitle}>
              {t("medios.album.emptyTitle")}
            </NativeText>
            <NativeText style={styles.emptyBody}>
              {canUploadPhotos(trip)
                ? t("medios.album.emptyBody")
                : t("medios.album.emptyBodyViewer")}
            </NativeText>
          </View>
        )}
      </TripScreen>
      {viewer.element}
    </>
  );
}

function AlbumView({
  trip,
  album,
  onPlayVideo,
}: {
  trip: Trip;
  album: Album<TripMedia>;
  onPlayVideo: ReturnType<typeof useMediaViewer>["open"];
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const headers = useMediaHeaders();
  const byline = useByline();
  const [placing, setPlacing] = useState(false);
  // Colocar necesita red.
  const online = useIsOnline();
  const numberOf = (one: TripMedia) => album.order.indexOf(one) + 1;
  // La foto, en el visor del álbum; el vídeo, a pantalla completa aquí mismo.
  const open = (one: TripMedia) => {
    if (one.kind === "photo") {
      router.push(`/viajes/${trip.id}/fotos/${one.id}`);
      return;
    }
    const stop = trip.days
      .flatMap((day) => day.stops)
      .find((candidate) => candidate.id === one.stopId);
    onPlayVideo({
      items: [
        {
          ...videoItem(
            { ...one, tripId: trip.id, durationSeconds: one.durationSeconds ?? 0 },
            headers,
          ),
          byline: byline("video", one.uploadedBy),
        },
      ],
      start: 0,
      title: stop?.place.name ?? "",
      stopId: stop?.id ?? null,
    });
  };
  const placeable = album.unplaced.filter((one) => canEditPhoto(trip, one));
  return (
    <>
      {album.days.map((day) => (
        <View key={day.dayNumber}>
          {/* La rejilla del día todavía no existe: el título no se pulsa. */}
          <View style={styles.dayHead}>
            <NativeText accessibilityRole="header" style={styles.dayTitle}>
              {t("medios.album.day", { day: day.dayNumber, date: shortDate(day.date) })}
            </NativeText>
            <View style={styles.seeAll}>
              <NativeText style={styles.seeAllText}>
                {t("medios.album.seeAll", { count: day.media.length })}
              </NativeText>
              <Icon name="chevron-right" size={iconSize.action} color={colors.accent} />
            </View>
          </View>
          <Tiles
            trip={trip}
            media={day.media}
            max={DAY_TILES}
            numberOf={numberOf}
            onOpen={open}
            tileStyle={styles.dayTile}
          />
        </View>
      ))}
      {album.unplaced.length === 0 ? null : placing && placeable.length > 0 ? (
        <PlacePanel
          // Al colocar una, el panel sigue con la siguiente desde cero.
          key={(placeable[0] as TripMedia).id}
          trip={trip}
          media={placeable[0] as TripMedia}
          onCancel={() => {
            setPlacing(false);
          }}
        />
      ) : (
        <View style={styles.unplaced}>
          <NativeText accessibilityRole="header" style={styles.unplacedTitle}>
            {t("medios.album.unplaced", { count: album.unplaced.length })}
          </NativeText>
          <View style={styles.unplacedRow}>
            <View style={styles.unplacedTiles}>
              <Tiles
                trip={trip}
                media={album.unplaced}
                max={UNPLACED_TILES}
                more={album.unplaced.length - UNPLACED_TILES}
                numberOf={numberOf}
                onOpen={open}
                tileStyle={styles.unplacedTile}
              />
            </View>
            {placeable.length === 0 ? null : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("medios.album.place")}
                {...(online ? {} : { accessibilityHint: t("sinconexion.needsNetwork") })}
                accessibilityState={{ disabled: !online }}
                disabled={!online}
                onPress={() => {
                  setPlacing(true);
                }}
                hitSlop={hitSlopTo44(controlHeight.min)}
                style={[styles.placeButton, !online && styles.placeDisabled]}
              >
                <NativeText style={styles.placeText}>{t("medios.album.place")}</NativeText>
              </Pressable>
            )}
          </View>
        </View>
      )}
    </>
  );
}

/** La miniatura de una foto o la portada de un vídeo. */
function MediaThumb({
  trip,
  media,
  style,
  children,
}: {
  trip: Trip;
  media: TripMedia;
  style: object;
  children?: React.ReactNode;
}) {
  const headers = useMediaHeaders();
  return media.kind === "photo" ? (
    <PhotoThumb tripId={trip.id} photoId={media.id} style={style}>
      {children}
    </PhotoThumb>
  ) : (
    <PhotoSlot
      id={media.id}
      source={{ uri: videoPosterUri(trip.id, media.id), headers }}
      testID={`video-thumb-${media.id}`}
      style={style}
    >
      {children}
    </PhotoSlot>
  );
}

/** Fila de miniaturas a columnas iguales; con `more`, la última dice «+N». */
function Tiles({
  trip,
  media,
  max,
  more = 0,
  numberOf,
  onOpen,
  tileStyle,
}: {
  trip: Trip;
  media: TripMedia[];
  max: number;
  more?: number;
  numberOf: (one: TripMedia) => number;
  onOpen: (one: TripMedia) => void;
  tileStyle: object;
}) {
  const { t } = useTranslation();
  const shown = media.slice(0, max);
  return (
    <View style={styles.tiles}>
      {shown.map((one, index) => {
        const name = t(one.kind === "video" ? "medios.album.video" : "medios.album.photo", {
          n: numberOf(one),
        });
        return (
          <Pressable
            key={one.id}
            accessibilityRole="button"
            accessibilityLabel={one.private ? `${name}, ${t("medios.album.private")}` : name}
            onPress={() => {
              onOpen(one);
            }}
            style={styles.tileCell}
          >
            <MediaThumb trip={trip} media={one} style={[styles.tile, tileStyle]}>
              {one.kind === "video" ? (
                <VideoChip seconds={one.durationSeconds} inset={spacing.xs} />
              ) : null}
              {one.private ? (
                // En un vídeo, abajo ya está la duración.
                <View style={[styles.private, one.kind === "video" && styles.privateTop]}>
                  <Icon name="lock" size={PRIVATE_ICON} color={colors.white} />
                  <NativeText numberOfLines={1} style={styles.privateText}>
                    {t("medios.album.private")}
                  </NativeText>
                </View>
              ) : null}
              {index === max - 1 && more > 0 ? (
                <View style={styles.more}>
                  <NativeText style={styles.moreText}>
                    {t("medios.album.more", { count: more })}
                  </NativeText>
                </View>
              ) : null}
            </MediaThumb>
          </Pressable>
        );
      })}
      {/* Huecos vacíos: las miniaturas mantienen su ancho aunque haya pocas. */}
      {Array.from({ length: Math.max(0, max - shown.length) }, (_, index) => (
        <View key={`hueco-${String(index)}`} style={styles.tileCell} />
      ))}
    </View>
  );
}

/**
 * «Colocar» una foto o un vídeo sin día: cualquier día del viaje y, si quieres, una de sus paradas. Al
 * guardarla pasa a su día y el panel sigue con la siguiente.
 */
function PlacePanel({
  trip,
  media,
  onCancel,
}: {
  trip: Trip;
  media: TripMedia;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const move = useMoveMedia(trip.id);
  const [day, setDay] = useState<number | null>(null);
  const [stopId, setStopId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const save = async () => {
    if (day === null) return;
    setBusy(true);
    setFailed(false);
    const result = await move(media, { dayNumber: day, stopId });
    setBusy(false);
    if (result.ok) {
      setDay(null);
      setStopId(null);
    } else {
      setFailed(true);
    }
  };
  return (
    <View style={styles.panel}>
      <View style={styles.panelHead}>
        <MediaThumb trip={trip} media={media} style={styles.panelThumb} />
        <View style={styles.panelText}>
          <NativeText accessibilityRole="header" style={styles.unplacedTitle}>
            {t(media.kind === "video" ? "medios.place.titleVideo" : "medios.place.title")}
          </NativeText>
          <NativeText style={styles.count}>{t("medios.place.hint")}</NativeText>
        </View>
      </View>
      <StopPicker
        trip={trip}
        day={day}
        stopId={stopId}
        onChange={(nextDay, nextStop) => {
          setDay(nextDay);
          setStopId(nextStop);
        }}
      />
      {failed ? <FieldError message={t("medios.place.error")} /> : null}
      <Button
        label={t("medios.place.save")}
        disabled={day === null}
        loading={busy}
        onPress={() => {
          void save();
        }}
      />
      <Button label={t("medios.place.cancel")} variant="text" onPress={onCancel} />
    </View>
  );
}

/** Cubre su contenedor (como `StyleSheet.absoluteFill`). */
const FILL = { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 } as const;
const PRIVATE_ICON = 11;
// Medidas del boceto: la fila de un día y la de «Sin día».
const DAY_TILE_HEIGHT = 80;
const UNPLACED_TILE_HEIGHT = 60;

const styles = StyleSheet.create({
  footer: { gap: spacing.sm },
  seenBy: { ...typography.caption, color: colors.textSecondary, textAlign: "center" },
  dayHead: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: controlHeight.min,
  },
  dayTitle: { ...typography.label, color: colors.text, flexShrink: 1 },
  seeAll: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  seeAllText: { ...typography.labelSmall, color: colors.accent },
  tiles: { flexDirection: "row", gap: spacing.sm },
  tileCell: { flex: 1 },
  tile: { borderRadius: spacing.sm2 },
  dayTile: { minHeight: DAY_TILE_HEIGHT },
  unplacedTile: { minHeight: UNPLACED_TILE_HEIGHT },
  private: {
    position: "absolute",
    left: spacing.xs,
    bottom: spacing.xs,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xxs2,
    maxWidth: "92%",
    backgroundColor: colors.overlay,
    borderRadius: radius.chip / 2,
    paddingHorizontal: spacing.xs2,
    paddingVertical: spacing.xxs,
  },
  privateTop: { top: spacing.xs, bottom: undefined },
  privateText: { ...typography.captionTinyStrong, color: colors.white, flexShrink: 1 },
  more: {
    ...FILL,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(16,35,31,.6)",
  },
  moreText: { ...typography.optionTitle, color: colors.white },
  unplaced: {
    gap: spacing.sm,
    marginTop: spacing.sm,
    padding: spacing.sm2,
    borderRadius: radius.sm,
    borderWidth: borderWidth.strong,
    borderColor: colors.warning,
    backgroundColor: colors.warningLight,
  },
  unplacedTitle: { ...typography.label, color: colors.warning },
  count: { ...typography.captionSmall, color: colors.textSecondary },
  unplacedRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  unplacedTiles: { flex: 1 },
  placeDisabled: { opacity: opacity.disabled },
  placeButton: {
    minHeight: controlHeight.min,
    justifyContent: "center",
    paddingHorizontal: spacing.md2,
    borderRadius: radius.chip,
    borderWidth: borderWidth.strong,
    borderColor: colors.warning,
    backgroundColor: colors.white,
  },
  placeText: { ...typography.labelSmall, color: colors.warning },
  panel: {
    gap: spacing.sm,
    marginTop: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.sm,
    borderWidth: borderWidth.strong,
    borderColor: colors.warning,
    backgroundColor: colors.white,
  },
  panelHead: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  panelThumb: { width: 60, minHeight: 60, borderRadius: spacing.sm2 },
  panelText: { flex: 1, gap: spacing.xxs },
  empty: { gap: spacing.md, paddingVertical: spacing.lg },
  emptyTitle: { ...typography.headline, color: colors.text },
  emptyBody: { ...typography.secondary, color: colors.textBody },
});
