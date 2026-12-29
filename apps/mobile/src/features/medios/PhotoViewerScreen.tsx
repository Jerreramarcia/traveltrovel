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
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { useGoBack } from "../../navigation/useGoBack";
import { StateScreen } from "../sistema";
import { useIsOnline } from "../sinconexion";
import { type Trip, WithTrip } from "../viajes";
import { useSession } from "../identidad";
import { buildAlbum } from "./album";
import { type Photo, photoUri } from "./api";
import { MediaViewer } from "./MediaViewer";
import { canEditPhoto } from "./roles";
import { usePhotos } from "./usePhotos";
import { useDeleteMedia } from "./useTripMedia";

const ON_DARK_SOFT = "rgba(255,255,255,.14)";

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
  const { session } = useSession();
  const remove = useDeleteMedia(trip.id);
  const [index, setIndex] = useState(start);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  // Borrar necesita red: sin ella el botón se ve apagado y dice por qué.
  const online = useIsOnline();
  const current = order[Math.min(index, order.length - 1)] as Photo;
  const stopOf = (photo: Photo) =>
    photo.stopId === null
      ? undefined
      : trip.days.flatMap((day) => day.stops).find((candidate) => candidate.id === photo.stopId);
  const stop = stopOf(current);
  // Las fotos del viaje nunca son públicas: cada una viaja con la cabecera de la sesión.
  const headers = { Authorization: `Bearer ${session?.accessToken ?? ""}` };

  const confirmDelete = async () => {
    setBusy(true);
    setFailed(false);
    const gone = await remove({ id: current.id, kind: "photo" });
    setBusy(false);
    if (gone) onClose();
    else setFailed(true);
  };

  return (
    <MediaViewer
      media={order.map((photo) => ({
        id: photo.id,
        kind: "photo" as const,
        source: null,
        image: { uri: photoUri(trip.id, photo.id, "image"), headers },
      }))}
      start={start}
      onClose={onClose}
      pagerTestID="photo-pager"
      photoTestID="photo-image"
      onIndexChange={(next) => {
        setIndex(next);
        setConfirming(false);
        setFailed(false);
      }}
      position={(i) => {
        const photo = order[i] as Photo;
        return photo.dayNumber === null
          ? t("medios.viewer.position", { index: i + 1, total: order.length })
          : t("medios.viewer.positionDay", {
              index: i + 1,
              total: order.length,
              day: photo.dayNumber,
            });
      }}
      title={(i) => stopOf(order[i] as Photo)?.place.name}
      byline={(i) => {
        const photo = order[i] as Photo;
        return photo.uploadedBy === null
          ? t("medios.viewer.byGone")
          : t("medios.viewer.by", { name: photo.uploadedBy.name });
      }}
      {...(stop === undefined
        ? {}
        : {
            onViewPlace: () => {
              router.push(`/viajes/${trip.id}/parada/${stop.id}`);
            },
          })}
      topAction={
        canEditPhoto(trip, current) ? (
          <RoundButton
            icon="trash"
            label={t("medios.viewer.delete")}
            disabled={!online}
            onPress={() => {
              setConfirming(true);
            }}
          />
        ) : undefined
      }
      footer={
        confirming ? (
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
        ) : undefined
      }
    />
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
  round: {
    width: controlHeight.min,
    minHeight: controlHeight.min,
    borderRadius: controlHeight.min / 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: ON_DARK_SOFT,
  },
  roundDisabled: { opacity: opacity.disabled },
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
