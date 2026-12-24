import {
  Button,
  colors,
  Icon,
  iconSize,
  opacity,
  spacing,
  typography,
  controlHeight,
} from "@app/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  FlatList,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  StyleSheet,
  Text as NativeText,
  useWindowDimensions,
  View,
} from "react-native";
import { useGoBack } from "../../navigation/useGoBack";
import { StateScreen } from "../sistema";
import { useIsOnline } from "../sinconexion";
import { type Trip, WithTrip } from "../viajes";
import { buildAlbum } from "./album";
import type { Photo } from "./api";
import { PhotoSlot, usePhotoSource } from "./parts";
import { canEditPhoto } from "./roles";
import { useDeletePhoto, usePhotos } from "./usePhotos";

/** Fondo del visor (boceto VisorFoto). */
const VIEWER_BACKGROUND = "#0B1714";
const ON_DARK_SOFT = "rgba(255,255,255,.14)";
const DOT_DIM = "rgba(255,255,255,.4)";
/** Medidas de los puntos de posición: el actual es alargado. */
const DOT_SIZE = spacing.xs2;
const DOT_ACTIVE_WIDTH = 18;
/** Puntos de posición que se ven a la vez. */
const DOTS = 5;

/**
 * Visor de fotos (boceto VisorFoto): la foto a pantalla completa, «3 / 14 · Día 1», la parada, «Foto
 * de <nombre>» y «Ver el lugar» si tiene parada; se desliza a la siguiente en el orden del álbum.
 * «Borrar» solo para quien la subió y el organizador. «Denunciar foto» y «Compartir» del boceto son
 * de otra fase y no se pintan.
 */
export function PhotoViewerScreen({ tripId, photoId }: { tripId: string; photoId: string }) {
  return <WithTrip tripId={tripId}>{(trip) => <Viewer trip={trip} photoId={photoId} />}</WithTrip>;
}

function Viewer({ trip, photoId }: { trip: Trip; photoId: string }) {
  const { t } = useTranslation();
  const goBack = useGoBack(`/viajes/${trip.id}/fotos`);
  const photos = usePhotos(trip.id);
  if (photos.data === undefined) {
    return photos.isError ? (
      <StateScreen
        kind="error"
        primary={{
          label: t("state.retry"),
          onPress: () => {
            void photos.refetch();
          },
        }}
      />
    ) : (
      <StateScreen kind="loading" />
    );
  }
  const order = buildAlbum(photos.data, trip).order;
  const start = order.findIndex((photo) => photo.id === photoId);
  if (start === -1) {
    return (
      <StateScreen
        kind="error"
        title={t("medios.viewer.goneTitle")}
        message={t("medios.viewer.goneBody")}
        primary={{ label: t("medios.viewer.toAlbum"), onPress: goBack }}
      />
    );
  }
  return <Pager trip={trip} order={order} start={start} onClose={goBack} />;
}

function Pager({
  trip,
  order,
  start,
  onClose,
}: {
  trip: Trip;
  order: Photo[];
  start: number;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const remove = useDeletePhoto(trip.id);
  const [index, setIndex] = useState(start);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  // Borrar necesita red: sin ella el botón se ve apagado y dice por qué.
  const online = useIsOnline();
  const current = order[Math.min(index, order.length - 1)] as Photo;
  const stop =
    current.stopId === null
      ? undefined
      : trip.days.flatMap((day) => day.stops).find((candidate) => candidate.id === current.stopId);
  const position =
    current.dayNumber === null
      ? t("medios.viewer.position", { index: index + 1, total: order.length })
      : t("medios.viewer.positionDay", {
          index: index + 1,
          total: order.length,
          day: current.dayNumber,
        });

  const onScrollEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = Math.round(event.nativeEvent.contentOffset.x / width);
    setIndex(Math.max(0, Math.min(order.length - 1, next)));
    setConfirming(false);
    setFailed(false);
  };

  const confirmDelete = async () => {
    setBusy(true);
    setFailed(false);
    const gone = await remove(current.id);
    setBusy(false);
    if (gone) onClose();
    else setFailed(true);
  };

  const firstDot = Math.max(0, Math.min(index - Math.floor(DOTS / 2), order.length - DOTS));
  const dots = Array.from({ length: Math.min(DOTS, order.length) }, (_, i) => firstDot + i);

  return (
    <View style={styles.screen}>
      <View style={styles.top}>
        <RoundButton icon="close" label={t("medios.viewer.close")} onPress={onClose} />
        <NativeText style={styles.position}>{position}</NativeText>
        {canEditPhoto(trip, current) ? (
          <RoundButton
            icon="trash"
            label={t("medios.viewer.delete")}
            disabled={!online}
            onPress={() => {
              setConfirming(true);
            }}
          />
        ) : null}
      </View>
      <FlatList
        testID="photo-pager"
        data={order}
        keyExtractor={(photo) => photo.id}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        initialScrollIndex={start}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        onMomentumScrollEnd={onScrollEnd}
        style={styles.pager}
        renderItem={({ item }) => <Slide trip={trip} photo={item} width={width} />}
      />
      <View style={styles.info}>
        {stop === undefined ? null : (
          <NativeText accessibilityRole="header" style={styles.title}>
            {stop.place.name}
          </NativeText>
        )}
        <NativeText style={styles.author}>
          {current.uploadedBy === null
            ? t("medios.viewer.byGone")
            : t("medios.viewer.by", { name: current.uploadedBy.name })}
        </NativeText>
        <View style={styles.dots}>
          {dots.map((dot) => (
            <View key={dot} style={[styles.dot, dot === index && styles.dotActive]} />
          ))}
        </View>
      </View>
      {confirming ? (
        <View style={styles.confirm}>
          <NativeText accessibilityRole="header" style={styles.confirmTitle}>
            {t("medios.viewer.deleteTitle")}
          </NativeText>
          <NativeText style={styles.confirmBody}>{t("medios.viewer.deleteBody")}</NativeText>
          {failed ? (
            <NativeText accessibilityRole="alert" style={styles.error}>
              {t("medios.viewer.deleteError")}
            </NativeText>
          ) : null}
          <Button
            label={t("medios.viewer.deleteConfirm")}
            loading={busy}
            onPress={() => {
              void confirmDelete();
            }}
          />
          <Button
            label={t("medios.viewer.cancel")}
            variant="onDark"
            disabled={busy}
            onPress={() => {
              setConfirming(false);
            }}
          />
        </View>
      ) : (
        <View style={styles.bottom}>
          {stop === undefined ? null : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("medios.viewer.viewPlace")}
              onPress={() => {
                router.push(`/viajes/${trip.id}/parada/${stop.id}`);
              }}
              style={styles.viewPlace}
            >
              <NativeText style={styles.viewPlaceText}>{t("medios.viewer.viewPlace")}</NativeText>
              <Icon name="chevron-right" size={iconSize.text} color={colors.white} />
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
}

function Slide({ trip, photo, width }: { trip: Trip; photo: Photo; width: number }) {
  const source = usePhotoSource(trip.id, photo.id, "image");
  return (
    <View style={{ width }}>
      <PhotoSlot
        id={photo.id}
        source={source}
        testID={`photo-image-${photo.id}`}
        fit="contain"
        style={styles.slide}
      />
    </View>
  );
}

function RoundButton({
  icon,
  label,
  disabled = false,
  onPress,
}: {
  icon: "close" | "trash";
  label: string;
  /** Sin red el botón se ve apagado y dice por qué («Necesita conexión»). */
  disabled?: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      {...(disabled ? { accessibilityHint: t("sinconexion.needsNetwork") } : {})}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.round, disabled && styles.roundDisabled]}
    >
      <Icon name={icon} size={iconSize.back} color={colors.white} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: VIEWER_BACKGROUND },
  top: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.lg3,
  },
  position: { ...typography.caption, flex: 1, color: colors.onDarkMuted },
  round: {
    width: controlHeight.min,
    minHeight: controlHeight.min,
    borderRadius: controlHeight.min / 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: ON_DARK_SOFT,
  },
  roundDisabled: { opacity: opacity.disabled },
  pager: { flex: 1 },
  slide: { flex: 1 },
  info: { gap: spacing.xs, paddingHorizontal: spacing.lg3, paddingTop: spacing.lg3 },
  title: { ...typography.headline, color: colors.white },
  author: { ...typography.bodySmall, color: colors.onDarkMuted, marginBottom: spacing.sm },
  dots: { flexDirection: "row", justifyContent: "center", gap: spacing.xs2 },
  dot: { width: DOT_SIZE, height: DOT_SIZE, borderRadius: DOT_SIZE / 2, backgroundColor: DOT_DIM },
  dotActive: { width: DOT_ACTIVE_WIDTH, backgroundColor: colors.white },
  bottom: {
    flexDirection: "row",
    justifyContent: "flex-end",
    minHeight: controlHeight.min,
    paddingHorizontal: spacing.lg3,
    paddingTop: spacing.md,
    paddingBottom: spacing.xl,
  },
  viewPlace: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs2,
    minHeight: controlHeight.min,
  },
  viewPlaceText: { ...typography.label, color: colors.white },
  confirm: {
    gap: spacing.sm,
    paddingHorizontal: spacing.lg3,
    paddingTop: spacing.md,
    paddingBottom: spacing.xl,
  },
  confirmTitle: { ...typography.bodyStrong, color: colors.white },
  confirmBody: { ...typography.caption, color: colors.onDarkMuted },
  error: { ...typography.caption, color: colors.white },
});
