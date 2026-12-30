import {
  colors,
  coverGradientFor,
  coverGradientPoints,
  radius,
  spacing,
  typography,
} from "@app/ui";
import { LinearGradient } from "expo-linear-gradient";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import type { Stop } from "./api";
import { useStopMeta } from "./ItineraryParts";

// Medida del boceto TimelineFotos: portada de cada parada de 168.
const STOP_HEIGHT = 168;

/**
 * Las fotos y vídeos de una parada, tal como las compone la ruta (`viajes` no conoce el álbum ni
 * los planes): cuántas hay, el consejo del plan del que se copió y cómo pintar su carrusel.
 */
export type StopMediaSlot = {
  photos: number;
  videos: number;
  tip: string | null;
  render: (badge: ReactNode, height: number) => ReactNode;
};
export type MediaByStop = Readonly<Record<string, StopMediaSlot | undefined>>;

/** Una parada del Plan «Con fotos»: su carrusel (o su degradado), nombre, datos y consejo. */
export function PhotoStopCard({
  stop,
  slot,
  onPress,
}: {
  stop: Stop;
  slot: StopMediaSlot | undefined;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const meta = useStopMeta()(stop);
  const tip = slot?.tip ?? stop.notes;
  const badge =
    stop.startTime === null ? null : (
      <View style={styles.time}>
        <NativeText style={styles.timeText}>{stop.startTime}</NativeText>
      </View>
    );
  return (
    <View style={styles.stop}>
      {slot !== undefined && slot.photos + slot.videos > 0 ? (
        slot.render(badge, STOP_HEIGHT)
      ) : (
        <LinearGradient
          colors={coverGradientFor(stop.id)}
          start={coverGradientPoints.start}
          end={coverGradientPoints.end}
          style={{ height: STOP_HEIGHT }}
        >
          <View style={styles.timeAbsolute}>{badge}</View>
        </LinearGradient>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("viajes.photosView.openStop", { name: stop.place.name })}
        onPress={onPress}
        style={styles.texts}
      >
        <NativeText style={styles.name}>{stop.place.name}</NativeText>
        {meta === "" ? null : <NativeText style={styles.meta}>{meta}</NativeText>}
        {tip === null || tip === "" ? null : (
          <NativeText numberOfLines={3} style={styles.tip}>
            {tip}
          </NativeText>
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  stop: { backgroundColor: colors.white, borderRadius: radius.lg, overflow: "hidden" },
  texts: {
    minHeight: 44,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm2,
    paddingBottom: spacing.md,
  },
  name: { ...typography.optionTitle, color: colors.text },
  meta: { ...typography.captionSmall, color: colors.textSecondary, marginTop: spacing.xxs },
  tip: { ...typography.caption, color: colors.textBody, marginTop: spacing.xs2 },
  time: {
    backgroundColor: colors.white,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm2,
    paddingVertical: spacing.xxs2,
  },
  timeText: { ...typography.captionStrong, color: colors.accent },
  timeAbsolute: { position: "absolute", top: spacing.sm2, left: spacing.sm2 },
});
