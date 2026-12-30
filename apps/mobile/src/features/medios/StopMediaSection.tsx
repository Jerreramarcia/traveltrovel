import { borderWidth, Button, colors, Icon, iconSize, radius, spacing, typography } from "@app/ui";
import { useRouter } from "expo-router";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Pressable,
  ScrollView,
  type StyleProp,
  StyleSheet,
  Text as NativeText,
  View,
  type ViewStyle,
} from "react-native";
import { useIsOnline } from "../sinconexion";
import { useTrip } from "../viajes";
import { photoUri } from "./api";
import { MediaCarousel } from "./MediaCarousel";
import { MediaTile } from "./MediaTile";
import { PhotoSlot } from "./parts";
import type { UploadEntry } from "./queue/uploadQueue";
import { useUploads } from "./queue/useUploads";
import { canUploadPhotos } from "./roles";
import { photoItem, useMediaHeaders, videoItem } from "./tripMedia";
import { type TripMedia, useTripMedia } from "./useTripMedia";

type Props = {
  tripId: string;
  dayNumber: number;
  stopId: string;
  /** Cuántos viajeros lo verán; `null` mientras no se sabe. */
  travelerCount: number | null;
  /** El botón de volver, que va sobre el carrusel. */
  back?: ReactNode;
  /** El nombre de la parada: debajo de las fotos o, sin ellas, encima del hueco. */
  heading?: ReactNode;
};

/**
 * Las fotos y los vídeos de una parada (boceto ParadaFotos): carrusel, tira de miniaturas y «Añadir
 * foto aquí», que abre la hoja «Añadir» ya en esta parada. Sin medios, un hueco compacto (boceto
 * ParadaFotosB). Pulsar una foto abre el visor del viaje en ella. Lo que aún está en la cola de
 * subidas sale delante, con su estado: recién hecha, la foto ya está en su parada.
 */
export function StopMediaSection({
  tripId,
  dayNumber,
  stopId,
  travelerCount,
  back,
  heading,
}: Props) {
  const { t } = useTranslation();
  const router = useRouter();
  const trip = useTrip(tripId).data;
  const headers = useMediaHeaders();
  const { media: all, loaded } = useTripMedia(tripId);
  const [index, setIndex] = useState(0);
  const media = all.filter((one) => one.stopId === stopId);
  const online = useIsOnline();
  const uploaded = new Set(media.map((one) => one.id));
  // Lo que ya llegó al álbum no se pinta dos veces mientras la cola no lo da por hecho.
  const pending = useUploads({ tripId }).items.filter(
    (entry) =>
      (entry.target.kind === "tripPhoto" || entry.target.kind === "tripVideo") &&
      entry.target.stopId === stopId &&
      entry.status !== "done" &&
      !uploaded.has(entry.id),
  );
  const waiting = pending.filter((entry) => entry.status !== "failed").length;
  // Si se borra o se mueve la que se veía, el carrusel no se queda fuera.
  const shown = Math.min(index, Math.max(0, media.length - 1));
  const canAdd = trip !== undefined && canUploadPhotos(trip);

  const item = (one: TripMedia) =>
    one.kind === "video"
      ? videoItem({ id: one.id, tripId, durationSeconds: one.durationSeconds ?? 0 }, headers)
      : photoItem({ id: one.id, tripId }, headers);
  const open = (id: string) => {
    router.push(`/viajes/${tripId}/fotos/${id}`);
  };
  const add = () => {
    router.push(`/viajes/${tripId}/anadir?dayNumber=${String(dayNumber)}&stopId=${stopId}`);
  };
  const seenBy = (centered: boolean) =>
    !canAdd || travelerCount === null || travelerCount < 2 ? null : (
      <NativeText style={[styles.seenBy, centered && styles.centered]}>
        {t("medios.album.seenBy", { count: travelerCount })}
      </NativeText>
    );

  // Las miniaturas reparten el ancho solo cuando lo llenan: pocas, con la medida del boceto.
  const fill = pending.length + media.length >= STRIP_FULL;
  const size = fill ? styles.thumbFill : styles.thumb;
  const strip = (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.strip}
    >
      {pending.map((entry) => (
        <PendingTile
          key={entry.id}
          entry={entry}
          style={size}
          onOpenQueue={() => {
            router.push(`/viajes/${tripId}/subidas`);
          }}
        />
      ))}
      {media.map((one, position) => (
        <MediaTile
          key={one.id}
          testID={`stop-thumb-${one.id}`}
          item={
            one.kind === "video"
              ? item(one)
              : {
                  id: one.id,
                  kind: "photo",
                  source: { uri: photoUri(tripId, one.id, "thumb"), headers },
                }
          }
          onPress={() => {
            open(one.id);
          }}
          style={[size, position === shown && styles.thumbShown]}
        />
      ))}
    </ScrollView>
  );
  const offline =
    online || waiting === 0 ? null : (
      <NativeText style={[styles.seenBy, styles.centered]}>
        {t("medios.pick.addOffline", { count: waiting })}
      </NativeText>
    );
  const addButton = canAdd ? (
    <View style={styles.addBlock}>
      <Button label={t("medios.stop.add")} icon="camera" variant="secondary" onPress={add} />
      {seenBy(true)}
    </View>
  ) : null;

  if (media.length === 0 && pending.length > 0) {
    return (
      <>
        <View style={styles.topBar}>{back}</View>
        <View style={styles.body}>
          {heading}
          {strip}
          {offline}
          {addButton}
        </View>
      </>
    );
  }

  if (media.length === 0) {
    return (
      <>
        <View style={styles.topBar}>{back}</View>
        <View style={styles.body}>
          {heading}
          {canAdd ? (
            <View style={styles.addBlock}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("medios.stop.emptyAdd")}
                onPress={add}
                style={styles.empty}
              >
                <View style={styles.emptyIcon}>
                  <Icon name="camera" size={iconSize.row} color={colors.accent} />
                </View>
                <View style={styles.emptyTexts}>
                  <NativeText style={styles.emptyTitle}>{t("medios.stop.emptyAdd")}</NativeText>
                  {/* Sin las dos listas no se sabe que no haya ninguna. */}
                  {loaded ? (
                    <NativeText style={styles.emptyBody}>{t("medios.stop.emptyBody")}</NativeText>
                  ) : null}
                </View>
              </Pressable>
              {seenBy(false)}
            </View>
          ) : null}
        </View>
      </>
    );
  }

  return (
    <>
      <View>
        <MediaCarousel
          testID="stop-carousel"
          media={media.map(item)}
          index={shown}
          onIndexChange={setIndex}
          onOpen={(one) => {
            open(one.id);
          }}
          height={HERO_HEIGHT}
          counter="bottom"
          dots={false}
        />
        <View style={styles.back}>{back}</View>
        {media[shown]?.private === true ? (
          <View pointerEvents="none" style={styles.private}>
            <Icon name="lock" size={iconSize.action} color={colors.white} />
            <NativeText style={styles.privateText}>{t("medios.album.private")}</NativeText>
          </View>
        ) : null}
      </View>
      <View style={styles.body}>
        {media.length > 1 || pending.length > 0 ? strip : null}
        {offline}
        {addButton}
        {heading}
      </View>
    </>
  );
}

/** Una foto o un vídeo que aún está en la cola: su miniatura y en qué va. Fallada, abre «Subidas». */
function PendingTile({
  entry,
  style,
  onOpenQueue,
}: {
  entry: UploadEntry;
  style: StyleProp<ViewStyle>;
  onOpenQueue: () => void;
}) {
  const { t } = useTranslation();
  const video = entry.target.kind === "tripVideo";
  const failed = entry.status === "failed";
  const kind = t(video ? "medios.media.video" : "medios.media.photo");
  const state = t(
    `medios.stop.tile.${entry.status === "failed" || entry.status === "uploading" ? entry.status : "queued"}`,
  );
  return (
    <Pressable
      testID={`stop-pending-${entry.id}`}
      accessibilityRole={failed ? "button" : "image"}
      accessibilityLabel={failed ? t("medios.stop.failedLabel", { kind }) : `${kind}, ${state}`}
      disabled={!failed}
      onPress={onOpenQueue}
      style={[styles.pending, style]}
    >
      <PhotoSlot
        id={entry.id}
        source={entry.thumbUri === null ? null : { uri: entry.thumbUri }}
        style={StyleSheet.absoluteFill}
      />
      {video ? (
        <View style={styles.videoMark}>
          <Icon name="play" size={spacing.sm2} color={colors.white} />
        </View>
      ) : null}
      <View style={[styles.state, failed && styles.stateFailed]}>
        <NativeText numberOfLines={1} style={styles.stateText}>
          {state}
        </NativeText>
      </View>
    </Pressable>
  );
}

// Medidas de los bocetos ParadaFotos y ParadaFotosB.
const STRIP_FULL = 6;
const HERO_HEIGHT = 248;
const THUMB = { width: 53, height: 54 };
const EMPTY_HEIGHT = 72;
const EMPTY_ICON = 44;

const styles = StyleSheet.create({
  back: { position: "absolute", top: spacing.lg, left: spacing.lg },
  topBar: { flexDirection: "row", paddingTop: spacing.lg, paddingHorizontal: spacing.lg },
  private: {
    position: "absolute",
    top: spacing.lg,
    right: spacing.lg,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    backgroundColor: colors.overlay,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm2,
    paddingVertical: spacing.xxs,
  },
  privateText: { ...typography.captionTinyStrong, color: colors.white },
  body: { gap: spacing.md, paddingTop: spacing.sm2, paddingHorizontal: spacing.lg3 },
  // El hueco del contorno de la miniatura que se ve.
  strip: { flexGrow: 1, gap: spacing.xs2, padding: spacing.xxs2 },
  thumb: { width: THUMB.width, height: THUMB.height },
  thumbFill: { flex: 1, minWidth: THUMB.width, height: THUMB.height },
  pending: { overflow: "hidden", borderRadius: radius.input - 2 },
  videoMark: { position: "absolute", top: spacing.xxs2, left: spacing.xxs2 },
  state: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: "center",
    backgroundColor: colors.overlay,
    paddingVertical: spacing.xxs,
  },
  stateFailed: { backgroundColor: colors.danger },
  // Menor que la escala: «Subiendo» tiene que caber en la miniatura.
  stateText: { ...typography.captionTinyStrong, fontSize: 10, color: colors.white },
  thumbShown: {
    outlineStyle: "solid",
    outlineColor: colors.accent,
    outlineWidth: 2,
    outlineOffset: 1,
  },
  addBlock: { gap: spacing.xs2 },
  empty: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: EMPTY_HEIGHT,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: borderWidth.thin,
    borderStyle: "dashed",
    borderColor: colors.borderInput,
    backgroundColor: colors.white,
  },
  emptyIcon: {
    width: EMPTY_ICON,
    height: EMPTY_ICON,
    borderRadius: EMPTY_ICON / 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.accentLight,
  },
  emptyTexts: { flex: 1, gap: spacing.xxs },
  emptyTitle: { ...typography.bodyStrong, color: colors.text },
  emptyBody: { ...typography.caption, color: colors.textSecondary },
  seenBy: { ...typography.captionSmall, color: colors.textSecondary },
  centered: { textAlign: "center" },
});
