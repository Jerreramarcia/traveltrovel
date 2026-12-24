import {
  borderWidth,
  Button,
  colors,
  controlHeight,
  hitSlopTo44,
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
import { NeedsNetwork, useIsOnline } from "../sinconexion";
import { type Trip, TripScreen, WithTrip } from "../viajes";
import { type Album, buildAlbum } from "./album";
import type { Photo } from "./api";
import { monthYear, PhotoThumb, shortDate } from "./parts";
import { pickFromGallery, setPickedPhotos } from "./pickedPhotos";
import { canEditPhoto, canUploadPhotos } from "./roles";
import { photosKey, useMovePhoto, usePhotos } from "./usePhotos";

/** Miniaturas por día; la última dice cuántas más hay. */
const DAY_TILES = 4;
const UNPLACED_TILES = 3;

/**
 * «Fotos» del viaje (boceto Fotos): cuántas hay y cuántas están colocadas, una fila por día con su
 * parada principal y «Sin ubicación» con «Colocar». «Google Fotos», «iCloud», «Quitar la ubicación
 * exacta al publicar» y «Revisar paradas» del boceto son de otras fases y no se pintan. «Solo ver»
 * no añade fotos.
 */
export function PhotosScreen({ tripId }: { tripId: string }) {
  const queryClient = useQueryClient();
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
      {(trip) => <Photos trip={trip} />}
    </WithTrip>
  );
}

function Photos({ trip }: { trip: Trip }) {
  const { t } = useTranslation();
  const router = useRouter();
  const photos = usePhotos(trip.id);
  const canUpload = canUploadPhotos(trip);
  // Subir fotos necesita red.
  const online = useIsOnline();
  const album = photos.data === undefined ? null : buildAlbum(photos.data, trip);
  const add = async () => {
    const assets = await pickFromGallery();
    if (assets === null) return;
    setPickedPhotos(trip.id, assets);
    router.push(`/viajes/${trip.id}/fotos/elegir`);
  };
  return (
    <TripScreen
      label={t("medios.album.label", { trip: trip.name, month: monthYear(trip.startDate) })}
      title={canUpload ? t("medios.album.title") : t("medios.album.titleViewer")}
      titleSize="largeTitle"
      subtitle={t("medios.album.subtitle")}
      gap={spacing.md2}
      {...(canUpload
        ? {
            footer: (
              <View style={styles.footer}>
                <Button
                  label={t("medios.album.add")}
                  icon="image"
                  disabled={!online}
                  {...(online ? {} : { hint: t("sinconexion.needsNetwork") })}
                  onPress={() => {
                    void add();
                  }}
                />
                <NeedsNetwork />
              </View>
            ),
          }
        : {})}
    >
      {album === null ? (
        photos.isError ? (
          <QueryErrorCard
            message={t("medios.album.error")}
            onRetry={() => {
              void photos.refetch();
            }}
          />
        ) : null
      ) : album.total === 0 ? (
        <View style={styles.empty}>
          <NativeText accessibilityRole="header" style={styles.emptyTitle}>
            {t("medios.album.emptyTitle")}
          </NativeText>
          <NativeText style={styles.emptyBody}>
            {canUpload ? t("medios.album.emptyBody") : t("medios.album.emptyBodyViewer")}
          </NativeText>
        </View>
      ) : (
        <AlbumView trip={trip} album={album} />
      )}
    </TripScreen>
  );
}

function AlbumView({ trip, album }: { trip: Trip; album: Album }) {
  const { t } = useTranslation();
  const router = useRouter();
  const [placing, setPlacing] = useState(false);
  // Colocar una foto necesita red.
  const online = useIsOnline();
  const numberOf = (photo: Photo) => album.order.indexOf(photo) + 1;
  const open = (photo: Photo) => {
    router.push(`/viajes/${trip.id}/fotos/${photo.id}`);
  };
  const placeable = album.unplaced.filter((photo) => canEditPhoto(trip, photo));
  const progress = album.total === 0 ? 0 : album.placed / album.total;
  return (
    <>
      <View style={styles.progressCard}>
        <View style={styles.progressRow}>
          <NativeText style={styles.progressAdded}>
            {t("medios.album.added", { count: album.total })}
          </NativeText>
          <NativeText style={styles.progressPlaced}>
            {t("medios.album.placed", { count: album.placed })}
          </NativeText>
        </View>
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${String(Math.round(progress * 100))}%` }]} />
        </View>
      </View>
      {album.days.map((day) => (
        <View key={day.dayNumber} style={styles.day}>
          <View style={styles.dayHead}>
            <NativeText accessibilityRole="header" style={styles.dayTitle}>
              {day.mainStop === null
                ? t("medios.album.day", { day: day.dayNumber, date: shortDate(day.date) })
                : t("medios.album.dayStop", {
                    day: day.dayNumber,
                    date: shortDate(day.date),
                    stop: day.mainStop.place.name,
                  })}
            </NativeText>
            <NativeText style={styles.count}>
              {t("medios.album.count", { count: day.photos.length })}
            </NativeText>
          </View>
          <Tiles
            trip={trip}
            photos={day.photos}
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
          key={(placeable[0] as Photo).id}
          trip={trip}
          photo={placeable[0] as Photo}
          onCancel={() => {
            setPlacing(false);
          }}
        />
      ) : (
        <View style={styles.unplaced}>
          <View style={styles.dayHead}>
            <NativeText accessibilityRole="header" style={styles.unplacedTitle}>
              {t("medios.album.unplaced")}
            </NativeText>
            <NativeText style={styles.count}>
              {t("medios.album.count", { count: album.unplaced.length })}
            </NativeText>
          </View>
          <View style={styles.unplacedRow}>
            <View style={styles.unplacedTiles}>
              <Tiles
                trip={trip}
                photos={album.unplaced}
                max={UNPLACED_TILES}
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
                hitSlop={hitSlopTo44(controlHeight.compact)}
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

/** Fila de miniaturas a columnas iguales; la última, con «+N» si hay más. */
function Tiles({
  trip,
  photos,
  max,
  numberOf,
  onOpen,
  tileStyle,
}: {
  trip: Trip;
  photos: Photo[];
  max: number;
  numberOf: (photo: Photo) => number;
  onOpen: (photo: Photo) => void;
  tileStyle: object;
}) {
  const { t } = useTranslation();
  const shown = photos.slice(0, max);
  const more = photos.length - max;
  return (
    <View style={styles.tiles}>
      {shown.map((photo, index) => (
        <Pressable
          key={photo.id}
          accessibilityRole="button"
          accessibilityLabel={t("medios.album.photo", { n: numberOf(photo) })}
          onPress={() => {
            onOpen(photo);
          }}
          style={styles.tileCell}
        >
          <PhotoThumb tripId={trip.id} photoId={photo.id} style={[styles.tile, tileStyle]}>
            {index === max - 1 && more > 0 ? (
              <View style={styles.more}>
                <NativeText style={styles.moreText}>
                  {t("medios.album.more", { count: more })}
                </NativeText>
              </View>
            ) : null}
          </PhotoThumb>
        </Pressable>
      ))}
      {/* Huecos vacíos: las miniaturas mantienen su ancho aunque haya pocas. */}
      {Array.from({ length: Math.max(0, max - shown.length) }, (_, index) => (
        <View key={`hueco-${String(index)}`} style={styles.tileCell} />
      ))}
    </View>
  );
}

/**
 * «Colocar» una foto sin ubicación: cualquier día del viaje y, si quieres, una de sus paradas. Al
 * guardarla pasa a su día y el panel sigue con la siguiente.
 */
function PlacePanel({ trip, photo, onCancel }: { trip: Trip; photo: Photo; onCancel: () => void }) {
  const { t } = useTranslation();
  const move = useMovePhoto(trip.id);
  const [day, setDay] = useState<number | null>(null);
  const [stopId, setStopId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const stops = trip.days.find((d) => d.dayNumber === day)?.stops ?? [];
  const save = async () => {
    if (day === null) return;
    setBusy(true);
    setFailed(false);
    const result = await move(photo.id, { dayNumber: day, stopId });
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
        <PhotoThumb tripId={trip.id} photoId={photo.id} style={styles.panelThumb} />
        <View style={styles.panelText}>
          <NativeText accessibilityRole="header" style={styles.unplacedTitle}>
            {t("medios.place.title")}
          </NativeText>
          <NativeText style={styles.count}>{t("medios.place.hint")}</NativeText>
        </View>
      </View>
      <NativeText style={styles.fieldLabel}>{t("medios.place.day")}</NativeText>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={t("medios.place.day")}
        style={styles.chips}
      >
        {trip.days.map((option) => (
          <Chip
            key={option.dayNumber}
            label={t("medios.place.dayOption", {
              day: option.dayNumber,
              date: shortDate(option.date),
            })}
            selected={day === option.dayNumber}
            onPress={() => {
              setDay(option.dayNumber);
              setStopId(null);
            }}
          />
        ))}
      </View>
      {day === null ? null : (
        <>
          <NativeText style={styles.fieldLabel}>{t("medios.place.stop")}</NativeText>
          <View
            accessibilityRole="radiogroup"
            accessibilityLabel={t("medios.place.stop")}
            style={styles.chips}
          >
            <Chip
              label={t("medios.place.noStop")}
              selected={stopId === null}
              onPress={() => {
                setStopId(null);
              }}
            />
            {stops.map((stop) => (
              <Chip
                key={stop.id}
                label={stop.place.name}
                selected={stopId === stop.id}
                onPress={() => {
                  setStopId(stop.id);
                }}
              />
            ))}
          </View>
        </>
      )}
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

function Chip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ checked: selected, selected }}
      onPress={onPress}
      style={[styles.chip, selected && styles.chipSelected]}
    >
      <NativeText style={[styles.chipText, selected && styles.chipTextSelected]}>
        {label}
      </NativeText>
    </Pressable>
  );
}

/** Cubre su contenedor (como `StyleSheet.absoluteFill`). */
const FILL = { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 } as const;

const styles = StyleSheet.create({
  footer: { gap: spacing.xs2 },
  progressCard: {
    padding: spacing.md,
    gap: spacing.xs2,
    borderRadius: radius.sm,
    backgroundColor: colors.white,
  },
  progressRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  progressAdded: { ...typography.labelSmall, color: colors.text },
  progressPlaced: { ...typography.caption, color: colors.textSecondary },
  track: {
    height: spacing.sm,
    borderRadius: spacing.xs,
    backgroundColor: colors.neutralLight,
    overflow: "hidden",
  },
  fill: { height: spacing.sm, borderRadius: spacing.xs, backgroundColor: colors.accent },
  day: { gap: spacing.sm },
  dayHead: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: spacing.sm,
  },
  dayTitle: { ...typography.label, color: colors.text, flexShrink: 1 },
  count: { ...typography.captionSmall, color: colors.textSecondary },
  tiles: { flexDirection: "row", gap: spacing.sm },
  tileCell: { flex: 1 },
  tile: { borderRadius: spacing.sm2 },
  dayTile: { minHeight: 76 },
  unplacedTile: { minHeight: 60 },
  more: {
    ...FILL,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(16,35,31,.6)",
  },
  moreText: { ...typography.optionTitle, color: colors.white },
  unplaced: {
    gap: spacing.sm,
    padding: spacing.sm2,
    borderRadius: radius.sm,
    borderWidth: borderWidth.strong,
    borderColor: colors.danger,
    backgroundColor: colors.white,
  },
  unplacedTitle: { ...typography.label, color: colors.danger },
  unplacedRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  unplacedTiles: { flex: 1 },
  placeDisabled: { opacity: opacity.disabled },
  placeButton: {
    minHeight: controlHeight.compact,
    justifyContent: "center",
    paddingHorizontal: spacing.md2,
    borderRadius: radius.chip,
    backgroundColor: colors.cta,
  },
  placeText: { ...typography.labelSmall, color: colors.white },
  panel: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.sm,
    borderWidth: borderWidth.strong,
    borderColor: colors.danger,
    backgroundColor: colors.white,
  },
  panelHead: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  panelThumb: { width: 60, minHeight: 60, borderRadius: spacing.sm2 },
  panelText: { flex: 1, gap: spacing.xxs },
  fieldLabel: { ...typography.captionStrong, color: colors.textBody },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  chip: {
    minHeight: controlHeight.min,
    justifyContent: "center",
    paddingHorizontal: spacing.md2,
    borderRadius: radius.pill,
    borderWidth: borderWidth.thin,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  chipSelected: { backgroundColor: colors.text, borderColor: colors.text },
  chipText: { ...typography.labelSmall, color: colors.text },
  chipTextSelected: { color: colors.white },
  empty: { gap: spacing.md, paddingVertical: spacing.lg },
  emptyTitle: { ...typography.headline, color: colors.text },
  emptyBody: { ...typography.secondary, color: colors.textBody },
});
