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
import { useGoBack } from "../../../navigation/useGoBack";
import { AuthScreen, FieldError } from "../../../ui";
import {
  MediaTile,
  type PickedVideo,
  photosKey,
  pickFromGallery,
  pickVideo,
  uploadStopPhoto,
  uploadStopVideo,
} from "../../medios";
import { NeedsNetwork, useIsOnline } from "../../sinconexion";
import { type Item, STOP_MAX_PHOTOS, STOP_MAX_VIDEOS, tripItem } from "./album";
import { SaveStatus, useSaveErrorText } from "./parts";
import { type StopContext, WithStopMedia } from "./StopMedia";
import { useStopSelection } from "./useStopSelection";

/**
 * Álbum de una parada (boceto EditarMediaParada): lo elegido en su orden (la primera es la
 * portada), y añadir de las fotos del viaje o de la galería. Tocar una y luego otra la cambia de
 * sitio.
 */
export function StopAlbumScreen({ planId, stopId }: { planId: string; stopId: string }) {
  return (
    <WithStopMedia planId={planId} stopId={stopId}>
      {(context) => <Album context={context} />}
    </WithStopMedia>
  );
}

function Album({ context }: { context: StopContext }) {
  const { draft, tools, stop, tripId, placement, media } = context;
  const { t } = useTranslation();
  const router = useRouter();
  const queryClient = useQueryClient();
  const goBack = useGoBack(`/publicar/${draft.planId}/paradas`);
  const online = useIsOnline();
  const saveErrorText = useSaveErrorText();
  const { items, setItems, persist, autosave } = useStopSelection(draft, tools, stop.id);
  const [moving, setMoving] = useState<number | null>(null);
  const [busy, setBusy] = useState<"photos" | "video" | "saving" | null>(null);
  const [error, setError] = useState<string | null>(null);
  // El vídeo que no llegó a subir, para reintentarlo sin volver a elegirlo.
  const [failedVideo, setFailedVideo] = useState<PickedVideo | null>(null);

  const videos = items.filter((item) => media(item.source).kind === "video").length;
  const photos = items.length - videos;

  /** Guarda y, si va bien, sigue. */
  const then = async (go: () => void) => {
    setError(null);
    setBusy("saving");
    const failure = await persist();
    setBusy(null);
    if (failure === null) go();
    else setError(saveErrorText(draft, failure));
  };

  const touch = (index: number) => {
    if (moving === null || moving === index) {
      setMoving(moving === index ? null : index);
      return;
    }
    const next = [...items];
    next.splice(index, 0, ...next.splice(moving, 1));
    setItems(next);
    setMoving(null);
  };

  const uploadError = (status: number, code?: string) => {
    if (code === "VIDEO_TOO_LONG") return t("planes.publish.media.videoTooLong");
    if (status === 413) return t("planes.publish.media.uploadTooLarge");
    if (status === 429) return t("planes.publish.media.rateLimited");
    return t(status === 0 ? "planes.publish.errors.offline" : "planes.publish.media.uploadFailed");
  };

  /** Lo subido entra elegido, al final. */
  const keep = async (added: Item[]) => {
    if (added.length === 0) return;
    // Antes de guardar: el álbum del viaje tiene que saber qué es cada cosa (foto o vídeo).
    if (tripId !== null) await queryClient.invalidateQueries({ queryKey: photosKey(tripId) });
    const failure = await persist([...items, ...added]);
    if (failure !== null) setError(saveErrorText(draft, failure));
  };

  const addPhotos = async () => {
    if (placement === null || tripId === null) return;
    setError(null);
    const room = STOP_MAX_PHOTOS - photos;
    if (room <= 0) {
      setError(t("planes.publish.media.maxPhotos"));
      return;
    }
    const assets = await pickFromGallery();
    if (assets === null) return;
    setBusy("photos");
    const added: Item[] = [];
    let failed: string | null = assets.length > room ? t("planes.publish.media.maxPhotos") : null;
    for (const asset of assets.slice(0, room)) {
      const result = await uploadStopPhoto(tripId, asset, placement);
      if (result.ok) added.push(tripItem(stop.id, result.data.id));
      else failed = uploadError(result.status, result.code);
    }
    await keep(added);
    if (failed !== null) setError(failed);
    setBusy(null);
  };

  const addVideo = async (retry?: PickedVideo) => {
    if (placement === null || tripId === null) return;
    setError(null);
    if (videos >= STOP_MAX_VIDEOS) {
      setError(t("planes.publish.media.maxVideos"));
      return;
    }
    // Desde ya: en iOS el selector tarda unos segundos en recodificar el vídeo.
    setBusy("video");
    try {
      const picked = retry ?? (await pickVideo());
      if (picked === null) return;
      if ("error" in picked) {
        setError(
          t(
            picked.error === "tooLong"
              ? "planes.publish.media.videoTooLong"
              : "planes.publish.media.videoTooLarge",
          ),
        );
        return;
      }
      setFailedVideo(null);
      const result = await uploadStopVideo(tripId, picked, placement);
      if (!result.ok) setFailedVideo(picked);
      if (result.ok) await keep([tripItem(stop.id, result.data.id)]);
      else setError(uploadError(result.status, result.code));
    } catch {
      setError(t("planes.publish.media.videoUnreadable"));
    } finally {
      setBusy(null);
    }
  };

  const idle = busy === null;
  return (
    <AuthScreen
      label={t("planes.publish.media.place", { day: context.day, number: context.number })}
      title={stop.name}
      subtitle={t("planes.publish.media.albumHint")}
      onBack={goBack}
      gap={spacing.md}
      notice={<SaveStatus autosave={autosave} />}
      footer={
        <>
          {error === null ? null : <FieldError message={error} />}
          <Button
            label={t("planes.publish.media.saveAlbum")}
            disabled={!online || !idle}
            onPress={() => void then(goBack)}
          />
          <NeedsNetwork />
        </>
      }
    >
      <View style={styles.grid}>
        {items.map((item, index) => {
          const shown = media(item.source);
          const number = index + 1;
          const name = t(
            shown.kind === "video" ? "planes.publish.media.video" : "planes.publish.media.photo",
            { number },
          );
          return (
            <View key={item.source.mediaId} style={styles.cell}>
              <View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    index === 0 ? t("planes.publish.media.coverOf", { name }) : name
                  }
                  accessibilityHint={t("planes.publish.media.moveHint")}
                  accessibilityState={{ selected: moving === index }}
                  disabled={!idle}
                  onPress={() => {
                    touch(index);
                  }}
                  style={[styles.square, moving === index && styles.moving]}
                >
                  <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                    <MediaTile item={shown} onPress={() => undefined} style={styles.fill} />
                  </View>
                </Pressable>
                {index === 0 ? (
                  <View pointerEvents="none" style={styles.cover}>
                    <NativeText style={styles.coverText}>
                      {t("planes.publish.media.cover")}
                    </NativeText>
                  </View>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t(
                    shown.kind === "video"
                      ? "planes.publish.media.removeVideo"
                      : "planes.publish.media.removePhoto",
                    { number },
                  )}
                  disabled={!idle}
                  hitSlop={hitSlopTo44(REMOVE)}
                  onPress={() => {
                    setMoving(null);
                    setItems(items.filter((one) => one !== item));
                  }}
                  style={styles.remove}
                >
                  <Icon name="close" size={iconSize.action} color={colors.text} />
                </Pressable>
              </View>
            </View>
          );
        })}
        <View style={styles.cell}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("planes.publish.media.add")}
            disabled={!online || !idle}
            onPress={() =>
              void then(() => {
                router.push(`/publicar/${draft.planId}/elegir/${stop.id}`);
              })
            }
            style={[styles.square, styles.add]}
          >
            <Icon name="plus" size={iconSize.row} color={colors.accent} />
            <NativeText style={styles.addText}>{t("planes.publish.media.add")}</NativeText>
          </Pressable>
        </View>
      </View>
      <View style={styles.buttons}>
        {(["photos", "video"] as const).map((kind) => {
          const label = t(
            kind === "photos" ? "planes.publish.media.addPhotos" : "planes.publish.media.addVideo",
          );
          return (
            <Pressable
              key={kind}
              accessibilityRole="button"
              accessibilityLabel={label}
              accessibilityState={{ disabled: !online || !idle || placement === null }}
              disabled={!online || !idle || placement === null}
              onPress={() => void (kind === "photos" ? addPhotos() : addVideo())}
              style={styles.outline}
            >
              <NativeText style={styles.outlineText}>{label}</NativeText>
            </Pressable>
          );
        })}
        {failedVideo === null ? null : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("planes.publish.media.videoRetry")}
            disabled={!online || !idle}
            onPress={() => void addVideo(failedVideo)}
            style={styles.outline}
          >
            <NativeText style={styles.outlineText}>
              {t("planes.publish.media.videoRetry")}
            </NativeText>
          </Pressable>
        )}
      </View>
      {busy === "photos" || busy === "video" ? (
        <NativeText accessibilityLiveRegion="polite" style={styles.note}>
          {t(
            busy === "video"
              ? "planes.publish.media.preparingVideo"
              : "planes.publish.media.uploading",
          )}
        </NativeText>
      ) : null}
      {placement === null ? (
        <NativeText style={styles.note}>
          {t(tripId === null ? "planes.publish.media.noTrip" : "planes.publish.media.stopChanged")}
        </NativeText>
      ) : null}
      <NativeText style={styles.note}>{t("planes.publish.media.limits")}</NativeText>
    </AuthScreen>
  );
}

const REMOVE = 28;
const GAP = spacing.xs;

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", margin: -GAP / 2 },
  cell: { width: "33.333%", padding: GAP / 2 },
  square: { aspectRatio: 1, borderRadius: radius.input - 2, overflow: "hidden" },
  fill: { flex: 1 },
  moving: { borderWidth: 3, borderColor: colors.accent },
  cover: {
    position: "absolute",
    left: spacing.xs2,
    top: spacing.xs2,
    backgroundColor: colors.accent,
    borderRadius: radius.chip / 2,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xxs,
  },
  coverText: { ...typography.captionTinyStrong, color: colors.white },
  remove: {
    position: "absolute",
    right: spacing.xs,
    top: spacing.xs,
    width: REMOVE,
    height: REMOVE,
    borderRadius: REMOVE / 2,
    backgroundColor: colors.white,
    alignItems: "center",
    justifyContent: "center",
  },
  add: {
    borderWidth: borderWidth.strong,
    borderStyle: "dashed",
    borderColor: colors.accent,
    backgroundColor: colors.accentLight,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
  },
  addText: { ...typography.labelSmall, color: colors.accent },
  buttons: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  outline: {
    minHeight: controlHeight.min,
    justifyContent: "center",
    paddingHorizontal: spacing.md2,
    borderRadius: radius.chip,
    borderWidth: borderWidth.strong,
    borderColor: colors.text,
  },
  outlineText: { ...typography.labelSmall, color: colors.text },
  note: { ...typography.caption, color: colors.textSecondary },
});
