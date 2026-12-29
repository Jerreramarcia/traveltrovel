import { borderWidth, Button, colors, Icon, iconSize, radius, spacing, typography } from "@app/ui";
import { useRouter } from "expo-router";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, StyleSheet, Text as NativeText, View } from "react-native";
import { useTrip } from "../viajes";
import { photoUri } from "./api";
import { MediaCarousel } from "./MediaCarousel";
import { MediaTile } from "./MediaTile";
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
 * ParadaFotosB). Pulsar una foto abre el visor del viaje en ella.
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
  const seenBy =
    !canAdd || travelerCount === null || travelerCount < 2 ? null : (
      <NativeText style={[styles.seenBy, media.length > 0 && styles.centered]}>
        {t("medios.album.seenBy", { count: travelerCount })}
      </NativeText>
    );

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
              {seenBy}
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
        {media.length > 1 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.strip}
          >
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
                style={[styles.thumb, position === shown && styles.thumbShown]}
              />
            ))}
          </ScrollView>
        ) : null}
        {canAdd ? (
          <View style={styles.addBlock}>
            <Button label={t("medios.stop.add")} icon="camera" variant="secondary" onPress={add} />
            {seenBy}
          </View>
        ) : null}
        {heading}
      </View>
    </>
  );
}

// Medidas de los bocetos ParadaFotos y ParadaFotosB.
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
  thumb: { flex: 1, minWidth: THUMB.width, height: THUMB.height },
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
