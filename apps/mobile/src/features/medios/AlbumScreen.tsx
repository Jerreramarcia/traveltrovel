import {
  borderWidth,
  Button,
  colors,
  controlHeight,
  hitSlopTo44,
  Icon,
  iconSize,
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
import { MediaGrid, MediaThumb } from "./MediaGrid";
import { MoveSheet } from "./MoveSheet";
import { shortDate } from "./parts";
import { pickMediaFromGallery, setPickedPhotos } from "./pickedPhotos";
import { UploadsBanner } from "./queue/UploadsBanner";
import { canEditPhoto, canUploadPhotos } from "./roles";
import { VideoChip } from "./MediaTile";
import { photosKey } from "./usePhotos";
import { type TripMedia, useTripMedia } from "./useTripMedia";

/** Miniaturas por día; el título dice cuántas hay. */
const DAY_TILES = 4;
const UNPLACED_TILES = 3;

/**
 * «Fotos del viaje» (boceto FotosViaje): las fotos y vídeos juntos, un grupo por día (que abre su
 * rejilla) y «Sin día» con «Seleccionar» para colocar varios a la vez. Lo de un recuerdo «Solo tú» lleva su candado. «Solo ver» no añade. Cuántos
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
  const { media, loaded, error, refetch } = useTripMedia(trip.id);
  // Con la galería abierta no se puede volver a pulsar «Añadir».
  const [picking, setPicking] = useState(false);
  const [pickError, setPickError] = useState<string | null>(null);
  const add = async () => {
    setPicking(true);
    setPickError(null);
    let assets;
    try {
      assets = await pickMediaFromGallery();
    } catch {
      setPickError(t("medios.pick.galleryError"));
      return;
    } finally {
      setPicking(false);
    }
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
                  {pickError === null ? null : <FieldError message={pickError} />}
                  <Button
                    label={t("medios.album.add")}
                    icon="plus"
                    disabled={picking}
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
          <AlbumView trip={trip} album={buildAlbum(media, trip)} />
        ) : !loaded || error !== null ? null : (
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
    </>
  );
}

function AlbumView({ trip, album }: { trip: Trip; album: Album<TripMedia> }) {
  const { t } = useTranslation();
  const router = useRouter();
  // Lo marcado en «Sin día»; `null`, sin seleccionar.
  const [selection, setSelection] = useState<ReadonlySet<string> | null>(null);
  const [moving, setMoving] = useState(false);
  // Colocar necesita red.
  const online = useIsOnline();
  const numberOf = (one: TripMedia) => album.order.indexOf(one) + 1;
  // Fotos y vídeos, en el mismo visor.
  const open = (one: TripMedia) => {
    router.push(`/viajes/${trip.id}/fotos/${one.id}`);
  };
  const placeable = album.unplaced.filter((one) => canEditPhoto(trip, one));
  const chosen = placeable.filter((one) => selection?.has(one.id) === true);
  const toggle = (one: TripMedia) => {
    const next = new Set(selection);
    if (!next.delete(one.id)) next.add(one.id);
    setSelection(next);
  };
  return (
    <>
      {album.days.map((day) => {
        const title = t("medios.album.day", { day: day.dayNumber, date: shortDate(day.date) });
        const seeAll = t("medios.album.seeAll", { count: day.media.length });
        return (
          <View key={day.dayNumber}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${title}, ${seeAll}`}
              onPress={() => {
                router.push(`/viajes/${trip.id}/fotos/dia/${String(day.dayNumber)}`);
              }}
              style={styles.dayHead}
            >
              <NativeText style={styles.dayTitle}>{title}</NativeText>
              <View style={styles.seeAll}>
                <NativeText style={styles.seeAllText}>{seeAll}</NativeText>
                <Icon name="chevron-right" size={iconSize.action} color={colors.accent} />
              </View>
            </Pressable>
            <Tiles
              trip={trip}
              media={day.media}
              max={DAY_TILES}
              numberOf={numberOf}
              onOpen={open}
              tileStyle={styles.dayTile}
            />
          </View>
        );
      })}
      {album.unplaced.length === 0 ? null : (
        <View style={styles.unplaced}>
          <View style={styles.unplacedHead}>
            <NativeText accessibilityRole="header" style={styles.unplacedTitle}>
              {t("medios.album.unplaced", { count: album.unplaced.length })}
            </NativeText>
            {placeable.length === 0 ? null : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t(
                  selection === null ? "medios.album.select" : "medios.album.cancelSelect",
                )}
                onPress={() => {
                  setSelection(selection === null ? new Set() : null);
                }}
                hitSlop={hitSlopTo44(controlHeight.min)}
                style={styles.placeButton}
              >
                <NativeText style={styles.placeText}>
                  {t(selection === null ? "medios.album.select" : "medios.album.cancelSelect")}
                </NativeText>
              </Pressable>
            )}
          </View>
          {selection === null || placeable.length === 0 ? (
            <Tiles
              trip={trip}
              media={album.unplaced}
              max={UNPLACED_TILES}
              more={album.unplaced.length - UNPLACED_TILES}
              numberOf={numberOf}
              onOpen={open}
              tileStyle={styles.unplacedTile}
            />
          ) : (
            <>
              <MediaGrid
                trip={trip}
                media={album.unplaced}
                numberOf={numberOf}
                onPress={toggle}
                selected={selection}
                selectable={(one) => canEditPhoto(trip, one)}
              />
              <Button
                label={t("medios.album.placeCount", { count: chosen.length })}
                disabled={!online || chosen.length === 0}
                disabledReason={
                  !online
                    ? t("sinconexion.needsNetwork")
                    : chosen.length === 0
                      ? t("medios.pick.chooseOne")
                      : undefined
                }
                onPress={() => {
                  setMoving(true);
                }}
              />
            </>
          )}
        </View>
      )}
      {moving ? (
        <MoveSheet
          tripId={trip.id}
          media={chosen}
          onDone={(moved) => {
            setMoving(false);
            if (moved) setSelection(null);
          }}
        />
      ) : null}
    </>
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
  unplacedHead: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: spacing.sm,
  },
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
  empty: { gap: spacing.md, paddingVertical: spacing.lg },
  emptyTitle: { ...typography.headline, color: colors.text },
  emptyBody: { ...typography.secondary, color: colors.textBody },
});
