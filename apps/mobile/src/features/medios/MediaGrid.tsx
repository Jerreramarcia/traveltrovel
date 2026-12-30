import { borderWidth, colors, Icon, iconSize, radius, spacing, typography } from "@app/ui";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import type { Trip } from "../viajes";
import { VideoChip } from "./MediaTile";
import { PhotoSlot, PhotoThumb } from "./parts";
import { videoPosterUri } from "./stopMedia";
import { useMediaHeaders } from "./tripMedia";
import type { TripMedia } from "./useTripMedia";

/** La miniatura de una foto o la portada de un vídeo. */
export function MediaThumb({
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

/**
 * Cuadrícula de tres columnas (boceto FotosDia). Con `selected`, cada miniatura se marca; las que no
 * se pueden cambiar (`selectable`) salen apagadas.
 */
export function MediaGrid({
  trip,
  media,
  numberOf,
  onPress,
  selected,
  selectable,
}: {
  trip: Trip;
  media: readonly TripMedia[];
  numberOf: (one: TripMedia) => number;
  onPress: (one: TripMedia) => void;
  selected?: ReadonlySet<string> | undefined;
  selectable?: (one: TripMedia) => boolean;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.grid}>
      {media.map((one) => {
        const name = t(one.kind === "video" ? "medios.album.video" : "medios.album.photo", {
          n: numberOf(one),
        });
        const selecting = selected !== undefined;
        const checked = selected?.has(one.id) === true;
        const disabled = selecting && selectable?.(one) === false;
        return (
          <View key={one.id} style={styles.cell}>
            <Pressable
              accessibilityRole={selecting ? "checkbox" : "button"}
              accessibilityLabel={one.private ? `${name}, ${t("medios.album.private")}` : name}
              {...(selecting
                ? { accessibilityState: { checked, disabled }, "aria-checked": checked }
                : {})}
              disabled={disabled}
              onPress={() => {
                onPress(one);
              }}
            >
              <MediaThumb trip={trip} media={one} style={styles.tile}>
                {checked ? <View style={styles.veil} /> : null}
                {one.kind === "video" ? (
                  <VideoChip seconds={one.durationSeconds} inset={spacing.xs2} />
                ) : null}
                {one.private ? (
                  <View style={styles.private}>
                    <Icon name="lock" size={PRIVATE_ICON} color={colors.white} />
                    <NativeText numberOfLines={1} style={styles.privateText}>
                      {t("medios.album.private")}
                    </NativeText>
                  </View>
                ) : null}
                {selecting && !disabled ? (
                  <View style={[styles.mark, checked && styles.markChecked]}>
                    {checked ? (
                      <Icon name="check" size={iconSize.text} color={colors.white} />
                    ) : null}
                  </View>
                ) : null}
              </MediaThumb>
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

const PRIVATE_ICON = 11;
const MARK = 26;
const TILE_HEIGHT = 112;

const styles = StyleSheet.create({
  // El hueco de 6 entre miniaturas sale del relleno de cada celda: tres columnas exactas.
  grid: { flexDirection: "row", flexWrap: "wrap", margin: -spacing.xxs2 },
  cell: { width: "33.333%", padding: spacing.xxs2 },
  tile: { minHeight: TILE_HEIGHT, borderRadius: radius.input - 2 },
  veil: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderWidth: 3,
    borderColor: colors.accent,
    borderRadius: radius.input - 2,
    backgroundColor: "rgba(16,35,31,.25)",
  },
  mark: {
    position: "absolute",
    top: spacing.xs2,
    right: spacing.xs2,
    width: MARK,
    height: MARK,
    borderRadius: MARK / 2,
    borderWidth: borderWidth.strong,
    borderColor: colors.white,
    backgroundColor: "rgba(16,35,31,.25)",
    alignItems: "center",
    justifyContent: "center",
  },
  markChecked: { backgroundColor: colors.accent },
  private: {
    position: "absolute",
    left: spacing.xs2,
    top: spacing.xs2,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xxs2,
    maxWidth: "65%",
    backgroundColor: colors.overlay,
    borderRadius: radius.chip / 2,
    paddingHorizontal: spacing.xs2,
    paddingVertical: spacing.xxs,
  },
  privateText: { ...typography.captionTinyStrong, color: colors.white, flexShrink: 1 },
});
