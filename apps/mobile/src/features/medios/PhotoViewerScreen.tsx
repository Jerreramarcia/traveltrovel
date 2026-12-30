import {
  Button,
  colors,
  Icon,
  type IconName,
  iconSize,
  opacity,
  radius,
  spacing,
  typography,
} from "@app/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { useToast } from "../../lib/toast";
import { useGoBack } from "../../navigation/useGoBack";
import { useSession } from "../identidad";
import { StateScreen } from "../sistema";
import { useIsOnline } from "../sinconexion";
import { type Trip, WithTrip } from "../viajes";
import { buildAlbum } from "./album";
import { photoUri } from "./api";
import { MediaViewer } from "./MediaViewer";
import { MoveSheet } from "./MoveSheet";
import { shortDate } from "./parts";
import { canEditPhoto } from "./roles";
import { saveRemoteToLibrary } from "./saveToLibrary";
import { videoUri } from "./stopMedia";
import { photoItem, useByline, useMediaHeaders, videoItem } from "./tripMedia";
import { type TripMedia, useDeleteMedia, useTripMedia } from "./useTripMedia";

const ON_DARK_SOFT = "rgba(255,255,255,.14)";

/**
 * Visor del álbum (boceto VisorAcciones): fotos y vídeos a pantalla completa, en el orden del álbum,
 * con «3 / 14 · Día 1», la parada (que abre su ficha), quién la hizo y cuándo, y «Mover», «Guardar en
 * el móvil» y «Borrar». Mover y borrar, solo quien lo subió y el organizador. «Denunciar foto» y
 * «Compartir» del boceto VisorFoto son de otra fase y no se pintan. `photoId` puede ser un vídeo.
 */
export function PhotoViewerScreen({
  tripId,
  photoId,
  moving = false,
}: {
  tripId: string;
  photoId: string;
  /** Abre con la hoja «Mover a…» (maqueta: boceto VisorAccionesB). */
  moving?: boolean;
}) {
  return (
    <WithTrip tripId={tripId}>
      {(trip) => <Viewer trip={trip} mediaId={photoId} moving={moving} />}
    </WithTrip>
  );
}

function Viewer({ trip, mediaId, moving }: { trip: Trip; mediaId: string; moving: boolean }) {
  const { t } = useTranslation();
  const router = useRouter();
  const goBack = useGoBack(`/viajes/${trip.id}/fotos`);
  const { media, loaded, error, refetch } = useTripMedia(trip.id);
  const { session } = useSession();
  const toast = useToast();
  const headers = useMediaHeaders();
  const byline = useByline();
  const remove = useDeleteMedia(trip.id);
  // Borrar, mover y guardar necesitan red: sin ella se ven apagados y dicen por qué.
  const online = useIsOnline();
  const [currentId, setCurrentId] = useState(mediaId);
  // Lo ya borrado sale del visor sin esperar a que llegue la lista nueva.
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [sheet, setSheet] = useState(moving);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const order = buildAlbum(media, trip).order.filter((one) => !removed.has(one.id));
  const at = order.findIndex((one) => one.id === currentId);
  const current = order[at];
  if (current === undefined) {
    if (error !== null) {
      return (
        <StateScreen
          kind="error"
          primary={{
            label: t("state.retry"),
            onPress: () => {
              void refetch();
            },
          }}
        />
      );
    }
    if (!loaded) return <StateScreen kind="loading" />;
    return (
      <StateScreen
        kind="error"
        title={t("medios.viewer.goneTitle")}
        message={t("medios.viewer.goneBody")}
        primary={{ label: t("medios.viewer.toAlbum"), onPress: goBack }}
      />
    );
  }

  const stopOf = (one: TripMedia) =>
    trip.days.flatMap((day) => day.stops).find((candidate) => candidate.id === one.stopId);
  const stop = stopOf(current);
  const video = current.kind === "video";

  const confirmDelete = async () => {
    setBusy(true);
    setFailed(false);
    const gone = await remove(current);
    setBusy(false);
    if (!gone) {
      setFailed(true);
      return;
    }
    setConfirming(false);
    const next = order[at + 1];
    if (next === undefined) {
      goBack();
      return;
    }
    setCurrentId(next.id);
    setRemoved(new Set([...removed, current.id]));
  };

  const save = async () => {
    if (session === null) return;
    setSaving(true);
    try {
      const result = await saveRemoteToLibrary(
        session.user.id,
        video ? videoUri(trip.id, current.id) : photoUri(trip.id, current.id, "image"),
        `${current.id}.${video ? "mp4" : "jpg"}`,
      );
      toast.show({
        message: t(result === "saved" ? "medios.viewer.saved" : "medios.viewer.saveDenied"),
      });
    } catch {
      toast.show({ message: t("medios.viewer.saveError") });
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <MediaViewer
        media={order.map((one) =>
          one.kind === "video"
            ? videoItem(
                { id: one.id, tripId: trip.id, durationSeconds: one.durationSeconds ?? 0 },
                headers,
              )
            : // La foto solo necesita su id y su viaje para pedir la imagen.
              photoItem({ id: one.id, tripId: trip.id }, headers),
        )}
        start={at}
        currentId={currentId}
        onClose={goBack}
        pagerTestID="photo-pager"
        photoTestID="photo-image"
        onIndexChange={(next) => {
          const shown = order[next];
          if (shown === undefined || shown.id === currentId) return;
          setCurrentId(shown.id);
          setConfirming(false);
          setFailed(false);
        }}
        position={(i) => {
          const day = order[i]?.dayNumber ?? null;
          const position = { index: i + 1, total: order.length };
          return day === null
            ? t("medios.viewer.position", position)
            : t("medios.viewer.positionDay", { ...position, day });
        }}
        title={(i) => stopOf(order[i] as TripMedia)?.place.name}
        byline={(i) => {
          const one = order[i] as TripMedia;
          const who = byline(one.kind, one.uploadedBy);
          return one.takenAt === null
            ? who
            : `${who} · ${shortDate(one.takenAt.slice(0, 10))}, ${one.takenAt.slice(11, 16)}`;
        }}
        {...(stop === undefined
          ? {}
          : {
              onViewPlace: () => {
                router.push(`/viajes/${trip.id}/parada/${stop.id}`);
              },
            })}
        actions={
          <View>
            <View style={[styles.actions, !online && styles.actionsOffline]}>
              {canEditPhoto(trip, current) ? (
                <Action
                  icon="folder-move"
                  label={t("medios.viewer.move")}
                  disabled={!online}
                  onPress={() => {
                    setSheet(true);
                  }}
                />
              ) : null}
              <Action
                icon="download"
                label={t("medios.viewer.save")}
                disabled={!online || saving}
                wide
                onPress={() => {
                  void save();
                }}
              />
              {canEditPhoto(trip, current) ? (
                <Action
                  icon="trash"
                  label={t("medios.viewer.delete")}
                  disabled={!online}
                  danger
                  onPress={() => {
                    setConfirming(true);
                  }}
                />
              ) : null}
            </View>
            {online ? null : (
              <NativeText style={styles.offline}>{t("sinconexion.needsNetwork")}</NativeText>
            )}
          </View>
        }
        footer={
          confirming ? (
            <View style={styles.confirm}>
              <NativeText accessibilityRole="header" style={styles.confirmTitle}>
                {t(video ? "medios.viewer.deleteTitleVideo" : "medios.viewer.deleteTitle")}
              </NativeText>
              <NativeText style={styles.confirmBody}>{t("medios.viewer.deleteBody")}</NativeText>
              {failed ? (
                <NativeText accessibilityRole="alert" style={styles.error}>
                  {t(video ? "medios.viewer.deleteErrorVideo" : "medios.viewer.deleteError")}
                </NativeText>
              ) : null}
              <Button
                label={t(
                  video ? "medios.viewer.deleteConfirmVideo" : "medios.viewer.deleteConfirm",
                )}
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
      {sheet && canEditPhoto(trip, current) ? (
        <MoveSheet
          tripId={trip.id}
          media={[current]}
          onDone={() => {
            setSheet(false);
          }}
        />
      ) : null}
    </>
  );
}

/** Una acción de la fila de abajo del visor. */
function Action({
  icon,
  label,
  disabled,
  danger = false,
  wide = false,
  onPress,
}: {
  icon: IconName;
  label: string;
  disabled: boolean;
  danger?: boolean;
  /** «Guardar en el móvil» es más ancha que las otras dos. */
  wide?: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const online = useIsOnline();
  const color = danger ? colors.danger : colors.white;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      {...(online ? {} : { accessibilityHint: t("sinconexion.needsNetwork") })}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.action,
        wide && styles.actionWide,
        danger && styles.actionDanger,
        disabled && styles.actionDisabled,
      ]}
    >
      <Icon name={icon} size={iconSize.back} color={color} />
      <NativeText style={[styles.actionText, { color }]}>{label}</NativeText>
    </Pressable>
  );
}

/** Alto de las acciones (boceto VisorAcciones). */
const ACTION_HEIGHT = 68;

const styles = StyleSheet.create({
  actions: {
    flexDirection: "row",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.lg3,
  },
  action: {
    flex: 1,
    minHeight: ACTION_HEIGHT,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    borderRadius: radius.lg,
    backgroundColor: ON_DARK_SOFT,
  },
  actionsOffline: { paddingBottom: spacing.sm },
  offline: {
    ...typography.captionSmall,
    color: colors.onDarkMuted,
    textAlign: "center",
    paddingBottom: spacing.lg3,
  },
  actionWide: { flex: 1.5 },
  actionDanger: { backgroundColor: colors.dangerLight },
  actionDisabled: { opacity: opacity.disabled },
  actionText: { ...typography.captionStrong, textAlign: "center" },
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
