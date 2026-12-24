import {
  colors,
  coverGradientFor,
  coverGradientPoints,
  coverScrim,
  Icon,
  iconSize,
  radius,
  SegmentedTabs,
  spacing,
  typography,
} from "@app/ui";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, StyleSheet, Text as NativeText, View } from "react-native";
import { useGoBack } from "../../navigation/useGoBack";
import { MediaCarousel } from "../medios";
import type { PlanDetail, PlanStop } from "./api";
import {
  countMedia,
  formatMinutes,
  mediaItem,
  orderedMedia,
  type PlanMediaItem,
} from "./planMedia";
import { useCountsText } from "./planParts";
import { WithPlan } from "./WithPlan";

// Medidas del boceto TimelineFotos: cabecera del día de 112, portada de cada parada de 168.
const DAY_HEIGHT = 112;
const STOP_HEIGHT = 168;
const SIDE = spacing.lg3;
const CONNECTOR_HEIGHT = 22;
const CONNECTOR_INDENT = 30;
const DASH = 2;

/**
 * El itinerario de un plan con sus fotos (boceto TimelineFotos): un día cada vez, con una tarjeta
 * por parada que lleva su carrusel de fotos y vídeos, la hora, la duración, el precio y el
 * consejo; entre paradas, cuánto cuesta ir. «Compacto» vuelve a la ficha. Pública.
 */
export function PlanWithPhotosScreen({ planId }: { planId: string }) {
  return <WithPlan planId={planId}>{(plan) => <WithPhotos plan={plan} />}</WithPlan>;
}

function WithPhotos({ plan }: { plan: PlanDetail }) {
  const { t } = useTranslation();
  const goBack = useGoBack(`/planes/${plan.id}`);
  const countsText = useCountsText();
  const [dayNumber, setDayNumber] = useState(plan.itinerary[0]?.day ?? 1);
  const day = plan.itinerary.find((candidate) => candidate.day === dayNumber) ?? plan.itinerary[0];
  const media = orderedMedia(plan);
  const ofDay = media.filter((item) => item.day?.day === day?.day);
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <NativeText style={styles.by}>
        {t("planes.withPhotos.by", { name: plan.author.name })}
      </NativeText>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={plan.title}
        onPress={goBack}
        style={styles.titleRow}
      >
        <NativeText accessibilityRole="header" style={styles.title}>
          {plan.title}
        </NativeText>
      </Pressable>
      {plan.itinerary.length > 1 ? (
        <View style={styles.tabs}>
          <SegmentedTabs
            items={plan.itinerary.map((item) => ({
              value: String(item.day),
              label: t("planes.withPhotos.day", { day: item.day }),
            }))}
            value={String(day?.day ?? 1)}
            onChange={(value) => {
              setDayNumber(Number(value));
            }}
          />
        </View>
      ) : null}
      <View style={styles.toggle}>
        <View style={styles.toggleBox}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("planes.withPhotos.compact")}
            accessibilityState={{ selected: false }}
            onPress={goBack}
            style={styles.toggleItem}
          >
            <Icon name="list" size={iconSize.action} color={colors.text} />
            <NativeText style={styles.toggleLabel}>{t("planes.withPhotos.compact")}</NativeText>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("planes.withPhotos.photos")}
            accessibilityState={{ selected: true }}
            onPress={() => undefined}
            style={[styles.toggleItem, styles.toggleOn]}
          >
            <Icon name="image" size={iconSize.action} color={colors.white} />
            <NativeText style={[styles.toggleLabel, styles.toggleLabelOn]}>
              {t("planes.withPhotos.photos")}
            </NativeText>
          </Pressable>
        </View>
      </View>
      {day === undefined ? null : (
        <>
          <View style={styles.dayCard}>
            <LinearGradient
              colors={coverGradientFor(`${plan.id}-${String(day.day)}`)}
              start={coverGradientPoints.start}
              end={coverGradientPoints.end}
              style={StyleSheet.absoluteFill}
            />
            <LinearGradient colors={coverScrim} style={StyleSheet.absoluteFill} />
            <View style={styles.dayTexts}>
              <NativeText style={styles.dayTitle}>
                {t("planes.plan.day", { day: day.day, title: day.title })}
              </NativeText>
              <NativeText style={styles.dayCounts}>
                {[
                  t("planes.withPhotos.stops", { count: day.stops.length }),
                  countsText(countMedia(ofDay.map((item) => item.media)), "and"),
                ]
                  .filter((part) => part !== "")
                  .join(" · ")}
              </NativeText>
            </View>
          </View>
          {day.stops.map((stop, position) => (
            <View key={stop.id}>
              <StopCard
                plan={plan}
                stop={stop}
                media={media.filter((item) => item.stop?.id === stop.id)}
              />
              {stop.travelToNext === null || position === day.stops.length - 1 ? null : (
                <View style={styles.connector}>
                  <NativeText style={styles.connectorText}>
                    {t("planes.withPhotos.travel", {
                      minutes: stop.travelToNext.minutes,
                      mode: t(`planes.withPhotos.modes.${stop.travelToNext.mode}`),
                    })}
                  </NativeText>
                </View>
              )}
            </View>
          ))}
        </>
      )}
    </ScrollView>
  );
}

function StopCard({
  plan,
  stop,
  media,
}: {
  plan: PlanDetail;
  stop: PlanStop;
  media: PlanMediaItem[];
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const badge = (
    <View style={styles.time}>
      <NativeText style={styles.timeText}>{stop.time}</NativeText>
    </View>
  );
  return (
    <View style={styles.stop}>
      {media.length > 0 ? (
        <MediaCarousel
          media={media.map((item) => mediaItem(plan.id, item.media, "full"))}
          height={STOP_HEIGHT}
          badge={badge}
          onOpen={(item) => {
            router.push(`/planes/${plan.id}/foto/${item.id}`);
          }}
        />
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
        accessibilityLabel={t("planes.withPhotos.openStop", { name: stop.name })}
        onPress={() => {
          router.push(`/planes/${plan.id}/parada/${stop.id}`);
        }}
        style={styles.stopTexts}
      >
        <NativeText style={styles.stopName}>{stop.name}</NativeText>
        <NativeText style={styles.stopMeta}>
          {`${formatMinutes(stop.durationMinutes)} · ${t(`planes.plan.prices.${stop.priceLevel}`).toLowerCase()}`}
        </NativeText>
        {stop.tip === null ? null : <NativeText style={styles.stopTip}>{stop.tip}</NativeText>}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: SIDE, paddingBottom: spacing.xl, gap: spacing.xs },
  by: { ...typography.caption, color: colors.textSecondary },
  titleRow: { minHeight: 44, justifyContent: "center" },
  title: { ...typography.title, color: colors.text },
  tabs: { marginBottom: spacing.sm },
  toggle: { flexDirection: "row", justifyContent: "flex-end", marginBottom: spacing.sm },
  toggleBox: {
    flexDirection: "row",
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.chip,
    padding: spacing.xxs2,
  },
  toggleItem: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs2,
    paddingHorizontal: spacing.md2,
    borderRadius: radius.chip,
  },
  toggleOn: { backgroundColor: colors.text },
  toggleLabel: { ...typography.labelSmall, color: colors.text },
  toggleLabelOn: { color: colors.white },
  dayCard: {
    minHeight: DAY_HEIGHT,
    borderRadius: radius.lg,
    overflow: "hidden",
    justifyContent: "flex-end",
    marginBottom: spacing.md,
  },
  dayTexts: { paddingHorizontal: spacing.md2, paddingBottom: spacing.sm2, paddingTop: spacing.xl },
  dayTitle: { ...typography.headline, fontSize: 20, lineHeight: 22, color: colors.white },
  dayCounts: { ...typography.captionSmall, color: colors.white, marginTop: spacing.xxs },
  stop: { backgroundColor: colors.white, borderRadius: radius.lg, overflow: "hidden" },
  stopTexts: {
    minHeight: 44,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm2,
    paddingBottom: spacing.md,
  },
  stopName: { ...typography.optionTitle, color: colors.text },
  stopMeta: { ...typography.captionSmall, color: colors.textSecondary, marginTop: spacing.xxs },
  stopTip: { ...typography.caption, color: colors.textBody, marginTop: spacing.xs2 },
  time: {
    backgroundColor: colors.white,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm2,
    paddingVertical: spacing.xxs2,
  },
  timeText: { ...typography.captionStrong, color: colors.accent },
  timeAbsolute: { position: "absolute", top: spacing.sm2, left: spacing.sm2 },
  connector: {
    minHeight: CONNECTOR_HEIGHT,
    marginLeft: CONNECTOR_INDENT,
    borderLeftWidth: DASH,
    borderLeftColor: colors.borderStrong,
    borderStyle: "dashed",
    paddingLeft: spacing.md2,
    justifyContent: "center",
  },
  connectorText: { ...typography.captionTiny, color: colors.textSecondary },
});
