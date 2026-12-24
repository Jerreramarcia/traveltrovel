import {
  borderWidth,
  Button,
  CircleIconButton,
  colors,
  radius,
  spacing,
  typography,
} from "@app/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, StyleSheet, Text as NativeText, View } from "react-native";
import { useGoBack } from "../../navigation/useGoBack";
import { MediaCarousel, MediaTile } from "../medios";
import { NeedsNetwork, useIsOnline } from "../sinconexion";
import { StateScreen } from "../sistema";
import { openInMaps } from "../viajes";
import type { PlanDay, PlanDetail, PlanStop } from "./api";
import {
  countMedia,
  groupMedia,
  type MediaGroup,
  mediaItem,
  mediaOf,
  orderedMedia,
} from "./planMedia";
import { useSavedThumb } from "./offline";
import { Avatar, useCountsText } from "./planParts";
import { FilterChip } from "./parts";
import { WithPlan } from "./WithPlan";

export type GalleryView = "dia" | "lugar" | "videos";

// Cuadrícula de tres columnas con 4 de separación (boceto GaleriaPlan) y miniaturas de 64.
const GRID_GAP = spacing.xs;
const THUMB = 64;
const STAGE_HEIGHT = 300;
const SIDE = spacing.lg3;

/**
 * Fotos y vídeos de un plan (bocetos GaleriaPlan, GaleriaGratis y GaleriaLugar): agrupados por día,
 * por lugar o solo los vídeos; con `view="lugar"` y `stopId`, la galería de una parada con su
 * carrusel, miniaturas, el consejo y «Ver la parada en el mapa». Pública, sin cuenta.
 */
export function PlanGalleryScreen({
  planId,
  view,
  stopId,
}: {
  planId: string;
  view: GalleryView;
  stopId?: string;
}) {
  return (
    <WithPlan planId={planId}>
      {(plan) =>
        view === "lugar" && stopId !== undefined ? (
          <PlaceGallery plan={plan} stopId={stopId} />
        ) : (
          <Gallery plan={plan} initial={view} />
        )
      }
    </WithPlan>
  );
}

function TopRow({ plan, label }: { plan: PlanDetail; label: string }) {
  const { t } = useTranslation();
  const goBack = useGoBack(`/planes/${plan.id}`);
  return (
    <View style={styles.top}>
      <CircleIconButton
        icon="chevron-left"
        accessibilityLabel={t("planes.gallery.back")}
        onPress={goBack}
      />
      <NativeText numberOfLines={1} style={styles.topLabel}>
        {label}
      </NativeText>
    </View>
  );
}

function Gallery({ plan, initial }: { plan: PlanDetail; initial: GalleryView }) {
  const { t } = useTranslation();
  const router = useRouter();
  const countsText = useCountsText();
  const savedThumb = useSavedThumb();
  const [view, setView] = useState<GalleryView>(initial === "lugar" ? "lugar" : initial);
  const all = orderedMedia(plan);
  const total = countMedia(mediaOf(plan));
  const groups: MediaGroup[] =
    view === "videos"
      ? [
          {
            key: "videos",
            day: null,
            stop: null,
            items: all.filter((i) => i.media.kind === "video"),
          },
        ]
      : groupMedia(plan, view === "dia" ? "day" : "stop");
  const openMedia = (id: string) => {
    router.push(`/planes/${plan.id}/foto/${id}`);
  };
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <TopRow plan={plan} label={plan.title} />
      <NativeText accessibilityRole="header" style={styles.title}>
        {t("planes.gallery.title")}
      </NativeText>
      {all.length === 0 ? (
        <NativeText style={styles.empty}>{t("planes.gallery.empty")}</NativeText>
      ) : (
        <>
          <NativeText style={styles.subtitle}>
            {t("planes.gallery.subtitle", {
              counts: countsText(total, "and"),
              name: plan.author.name,
            })}
          </NativeText>
          <View style={styles.tabs}>
            {(["dia", "lugar", "videos"] as const).map((tab) => (
              <FilterChip
                key={tab}
                size="tall"
                label={t(
                  `planes.gallery.tabs.${tab === "dia" ? "day" : tab === "lugar" ? "place" : "videos"}`,
                )}
                selected={view === tab}
                onPress={() => {
                  setView(tab);
                }}
              />
            ))}
          </View>
          {groups.map((group) => (
            <View key={group.key}>
              <GroupHeader
                group={group}
                by={view === "lugar" ? "stop" : "day"}
                onOpenPlace={
                  view === "lugar" && group.stop !== null
                    ? () => {
                        router.push(
                          `/planes/${plan.id}/galeria?vista=lugar&parada=${(group.stop as PlanStop).id}`,
                        );
                      }
                    : undefined
                }
                showHeader={view !== "videos"}
              />
              <View style={styles.grid}>
                {group.items.map((item) => (
                  <MediaTile
                    key={item.media.id}
                    item={mediaItem(
                      plan.id,
                      item.media,
                      "thumb",
                      savedThumb(plan.id, item.media.id),
                    )}
                    style={styles.gridTile}
                    onPress={() => {
                      openMedia(item.media.id);
                    }}
                  />
                ))}
              </View>
            </View>
          ))}
        </>
      )}
    </ScrollView>
  );
}

function GroupHeader({
  group,
  by,
  onOpenPlace,
  showHeader,
}: {
  group: MediaGroup;
  /** El grupo es un día o una parada (da el título). */
  by: "day" | "stop";
  onOpenPlace: (() => void) | undefined;
  showHeader: boolean;
}) {
  const { t } = useTranslation();
  const countsText = useCountsText();
  if (!showHeader) return null;
  const counts = countsText(countMedia(group.items.map((item) => item.media)), "dot");
  const title =
    by === "stop"
      ? (group.stop?.name ?? t("planes.gallery.other"))
      : group.day === null
        ? t("planes.gallery.other")
        : t("planes.plan.day", { day: group.day.day, title: group.day.title });
  const content = (
    <View style={styles.groupHeader}>
      <NativeText style={styles.groupTitle}>{title}</NativeText>
      <NativeText style={styles.groupCounts}>{counts}</NativeText>
    </View>
  );
  if (onOpenPlace === undefined) return content;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("planes.gallery.openPlace", { name: title })}
      onPress={onOpenPlace}
    >
      {content}
    </Pressable>
  );
}

function PlaceGallery({ plan, stopId }: { plan: PlanDetail; stopId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const online = useIsOnline();
  const countsText = useCountsText();
  const savedThumb = useSavedThumb();
  const [index, setIndex] = useState(0);
  const goBack = useGoBack(`/planes/${plan.id}`);
  const day: PlanDay | undefined = plan.itinerary.find((candidate) =>
    candidate.stops.some((s) => s.id === stopId),
  );
  const stop = day?.stops.find((s) => s.id === stopId);
  if (day === undefined || stop === undefined) {
    return (
      <StateScreen
        kind="error"
        title={t("planes.stop.notFoundTitle")}
        message={t("planes.stop.notFoundBody")}
        primary={{ label: t("planes.stop.back"), onPress: goBack }}
      />
    );
  }
  const own = orderedMedia(plan).filter((item) => item.stop?.id === stop.id);
  const items = own.map((item) => mediaItem(plan.id, item.media, "full"));
  const thumbs = own.map((item) =>
    mediaItem(plan.id, item.media, "thumb", savedThumb(plan.id, item.media.id)),
  );
  const open = (id: string) => {
    router.push(`/planes/${plan.id}/foto/${id}`);
  };
  return (
    <View style={styles.screen}>
      <ScrollView style={styles.flex} contentContainerStyle={styles.content}>
        <TopRow
          plan={plan}
          label={t("planes.gallery.placePosition", {
            day: day.day,
            index: day.stops.indexOf(stop) + 1,
            total: day.stops.length,
          })}
        />
        <NativeText accessibilityRole="header" style={styles.placeTitle}>
          {stop.name}
        </NativeText>
        {own.length === 0 ? (
          <NativeText style={styles.empty}>{t("planes.gallery.empty")}</NativeText>
        ) : (
          <>
            <NativeText style={styles.placeCounts}>
              {t("planes.gallery.placeCounts", {
                counts: countsText(countMedia(own.map((item) => item.media)), "and"),
                name: plan.author.name,
              })}
            </NativeText>
            <MediaCarousel
              testID="place-stage"
              media={items}
              height={STAGE_HEIGHT}
              index={index}
              onIndexChange={setIndex}
              counter="bottom"
              dots={false}
              style={styles.stage}
              onOpen={(item) => {
                open(item.id);
              }}
            />
            <ScrollView
              testID="place-thumbs"
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.thumbs}
              style={styles.thumbsScroll}
            >
              {thumbs.map((item, position) => (
                <MediaTile
                  key={item.id}
                  item={item}
                  style={styles.thumb}
                  onPress={() => {
                    if (position === index) open(item.id);
                    else setIndex(position);
                  }}
                />
              ))}
            </ScrollView>
          </>
        )}
        {stop.tip === null ? null : (
          <View style={styles.tip}>
            <View style={styles.tipHead}>
              <Avatar name={plan.author.name} size={28} />
              <NativeText style={styles.tipTitle}>
                {t("planes.stop.tipFrom", { name: plan.author.name })}
              </NativeText>
            </View>
            <NativeText style={styles.tipBody}>{stop.tip}</NativeText>
          </View>
        )}
      </ScrollView>
      <View style={styles.footer}>
        <Button
          label={t("planes.gallery.viewOnMap")}
          variant="secondary"
          disabled={!online}
          {...(online ? {} : { hint: t("sinconexion.needsNetwork") })}
          onPress={() => {
            void openInMaps({ name: stop.name, lat: stop.lat, lng: stop.lng }).catch(
              () => undefined,
            );
          }}
        />
        <NeedsNetwork />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  content: { padding: SIDE, paddingBottom: spacing.xl, gap: spacing.xs },
  top: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginBottom: spacing.md2 },
  topLabel: { ...typography.caption, flex: 1, color: colors.textSecondary },
  title: { ...typography.title, color: colors.text },
  subtitle: { ...typography.secondary, color: colors.textBody, marginBottom: spacing.sm },
  empty: { ...typography.secondary, color: colors.textSecondary, marginTop: spacing.md },
  tabs: { flexDirection: "row", gap: spacing.sm, marginBottom: spacing.md2 },
  groupHeader: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    minHeight: 44,
    marginTop: spacing.xxs,
    marginBottom: spacing.xxs,
    gap: spacing.sm,
  },
  groupTitle: { ...typography.monthTitle, color: colors.text, flex: 1 },
  groupCounts: { ...typography.captionSmall, color: colors.textSecondary },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: GRID_GAP, marginBottom: spacing.lg },
  gridTile: { width: "32.4%", aspectRatio: 1, borderRadius: radius.input - 2 },
  placeTitle: { ...typography.heading, color: colors.text },
  placeCounts: { ...typography.caption, color: colors.textSecondary, marginBottom: spacing.md },
  stage: { borderRadius: radius.lg, marginBottom: spacing.sm },
  thumbsScroll: { flexGrow: 0, marginBottom: spacing.md2 },
  thumbs: { gap: spacing.xs2 },
  thumb: { width: THUMB, height: THUMB, borderRadius: radius.input - 2 },
  tip: {
    backgroundColor: colors.white,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.xs,
  },
  tipHead: { flexDirection: "row", alignItems: "center", gap: spacing.sm2 },
  tipTitle: { ...typography.labelSmall, color: colors.accent },
  tipBody: { ...typography.secondary, color: colors.textBody },
  footer: {
    paddingTop: spacing.md,
    paddingHorizontal: SIDE,
    paddingBottom: spacing.lg,
    backgroundColor: colors.white,
    borderTopWidth: borderWidth.thin,
    borderTopColor: colors.border,
  },
});
