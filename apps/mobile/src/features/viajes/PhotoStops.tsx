import {
  colors,
  coverGradientFor,
  coverGradientPoints,
  coverScrim,
  radius,
  spacing,
  typography,
} from "@app/ui";
import { LinearGradient } from "expo-linear-gradient";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import type { Stop, Trip } from "./api";
import { formatTravel } from "./format";
import { TravelConnector, useStopMeta } from "./ItineraryParts";
import { weekdayShortDate } from "./tripDates";

// Medidas del boceto TimelineFotos: cabecera del día de 112, portada de cada parada de 168.
const DAY_HEIGHT = 112;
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

/** El día del viaje «Con fotos» (boceto TimelineFotos). */
export function PhotoStops({
  trip,
  dayNumber,
  mediaByStop,
  emptyText,
  onOpen,
}: {
  trip: Trip;
  dayNumber: number;
  mediaByStop: MediaByStop;
  emptyText: string;
  onOpen: (stop: Stop) => void;
}) {
  const { t } = useTranslation();
  const day = trip.days.find((candidate) => candidate.dayNumber === dayNumber);
  const stops = day?.stops ?? [];
  const slots = stops.map((stop) => mediaByStop[stop.id]);
  const photos = slots.reduce((sum, slot) => sum + (slot?.photos ?? 0), 0);
  const videos = slots.reduce((sum, slot) => sum + (slot?.videos ?? 0), 0);
  const media = [
    photos === 0 ? null : t("viajes.photosView.photos", { count: photos }),
    videos === 0 ? null : t("viajes.photosView.videos", { count: videos }),
  ]
    .filter((part) => part !== null)
    .join(t("viajes.photosView.and"));
  const counts = [t("viajes.photosView.stops", { count: stops.length }), media]
    .filter((part) => part !== "")
    .join(" · ");
  return (
    <View>
      <View style={styles.dayCard}>
        <LinearGradient
          colors={coverGradientFor(`${trip.id}-${String(dayNumber)}`)}
          start={coverGradientPoints.start}
          end={coverGradientPoints.end}
          style={StyleSheet.absoluteFill}
        />
        <LinearGradient colors={coverScrim} style={StyleSheet.absoluteFill} />
        <View style={styles.dayTexts}>
          <NativeText style={styles.dayTitle}>
            {day === undefined
              ? t("viajes.itinerary.day", { day: dayNumber })
              : t("viajes.photosView.dayTitle", {
                  day: dayNumber,
                  date: weekdayShortDate(day.date),
                })}
          </NativeText>
          <NativeText style={styles.dayCounts}>{counts}</NativeText>
        </View>
      </View>
      {stops.length === 0 ? <NativeText style={styles.empty}>{emptyText}</NativeText> : null}
      {stops.map((stop) => (
        <View key={stop.id}>
          {stop.travelFromPrevious === null ? (
            <View style={styles.gap} />
          ) : (
            <View style={styles.travel}>
              <TravelConnector text={formatTravel(stop.travelFromPrevious)} />
            </View>
          )}
          <StopCard
            stop={stop}
            slot={mediaByStop[stop.id]}
            onPress={() => {
              onOpen(stop);
            }}
          />
        </View>
      ))}
    </View>
  );
}

function StopCard({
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
  dayCard: {
    minHeight: DAY_HEIGHT,
    borderRadius: radius.lg,
    overflow: "hidden",
    justifyContent: "flex-end",
  },
  dayTexts: { paddingHorizontal: spacing.md2, paddingBottom: spacing.sm2, paddingTop: spacing.xl },
  dayTitle: { ...typography.headline, color: colors.white },
  dayCounts: { ...typography.captionSmall, color: colors.white, marginTop: spacing.xxs },
  empty: { ...typography.secondary, color: colors.textBody, marginTop: spacing.md },
  gap: { height: spacing.md },
  // El tramo compacto pega el traslado a la fila de encima; aquí va entre dos tarjetas.
  travel: { paddingTop: spacing.sm },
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
