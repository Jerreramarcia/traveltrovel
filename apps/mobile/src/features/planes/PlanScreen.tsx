import {
  borderWidth,
  Button,
  CircleIconButton,
  colors,
  coverGradientFor,
  coverGradientPoints,
  Icon,
  iconSize,
  radius,
  spacing,
  typography,
} from "@app/ui";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, StyleSheet, Text as NativeText, View } from "react-native";
import { useGoBack } from "../../navigation/useGoBack";
import { MediaCarousel, MediaTile } from "../medios";
import type { PlanDay, PlanDetail, PlanStop } from "./api";
import { Avatar, StatTile, useAccountAction } from "./planParts";
import { useSavedThumb } from "./offline";
import { mediaItem, orderedMedia, planPriceLevel } from "./planMedia";
import { useIsGuest } from "./useIsGuest";
import { WithPlan } from "./WithPlan";

// Medidas del boceto PlanGratis: portada de 210 que la hoja tapa 24 por abajo; tiras de 82.
const HERO_HEIGHT = 210;
const SHEET_OVERLAP = spacing.xl;
const STRIP_TILE = 82;
const STRIP_TILES = 4;
const SHEET_RADIUS = radius.pill;

/**
 * Ficha de un plan (bocetos PlanGratis y PlanGratisInvitado): portada con sus fotos, quién lo hizo,
 * duración, paradas, nivel de precio y ritmo, fotos y vídeos, qué incluye, el itinerario con sus
 * excursiones y consejos. Sin cuenta se lee igual, con el aviso y «Crear cuenta para guardarlo».
 * Los precios de pago, «Comprar», reseñas, «Plan probado» y el ajuste a fechas del boceto son de
 * otras fases y no se pintan. Necesita conexión.
 */
export function PlanScreen({ planId }: { planId: string }) {
  return <WithPlan planId={planId}>{(plan) => <Plan plan={plan} />}</WithPlan>;
}

function Plan({ plan }: { plan: PlanDetail }) {
  const { t } = useTranslation();
  const router = useRouter();
  const goBack = useGoBack("/descubrir");
  const guest = useIsGuest();
  const accountAction = useAccountAction(plan.id);
  const savedThumb = useSavedThumb();
  const media = orderedMedia(plan);
  const hasMedia = media.length > 0;
  const save = () => {
    accountAction("guardar", `/planes/${plan.id}/guardado`);
  };
  const travelers = t("planes.card.travelers", { count: plan.uses });
  const byline =
    plan.author.kind === "profile"
      ? plan.uses === 0
        ? t("planes.plan.creator")
        : t("planes.plan.creatorTravelers", { travelers })
      : plan.uses === 0
        ? t("planes.plan.starter")
        : t("planes.plan.starterTravelers", { travelers });
  const openMedia = (mediaId: string) => {
    router.push(`/planes/${plan.id}/foto/${mediaId}`);
  };
  const strip = media.slice(0, STRIP_TILES);
  const hiddenCount = media.length - STRIP_TILES + 1;

  return (
    <View style={styles.screen}>
      <ScrollView style={styles.flex} contentContainerStyle={styles.content}>
        <View style={styles.hero}>
          {hasMedia ? (
            <MediaCarousel
              testID="plan-hero"
              media={media.map((item) => mediaItem(plan.id, item.media, "full"))}
              height={HERO_HEIGHT}
              counter="bottom"
              dots={false}
              bottomInset={SHEET_OVERLAP}
              onOpen={(item) => {
                openMedia(item.id);
              }}
            />
          ) : (
            <LinearGradient
              colors={coverGradientFor(plan.id)}
              start={coverGradientPoints.start}
              end={coverGradientPoints.end}
              style={styles.noPhotos}
            >
              <NativeText style={styles.city}>{plan.city}</NativeText>
            </LinearGradient>
          )}
          <View style={styles.back}>
            <CircleIconButton
              icon="chevron-left"
              variant="onDark"
              accessibilityLabel={t("planes.plan.back")}
              onPress={goBack}
            />
          </View>
          <View style={styles.bookmark}>
            <CircleIconButton
              icon="bookmark"
              variant="onDark"
              accessibilityLabel={t("planes.plan.save")}
              onPress={save}
            />
          </View>
        </View>
        <View style={styles.sheet}>
          {guest ? (
            <View style={styles.guest}>
              <Icon name="user" size={iconSize.text} color={colors.warning} />
              <NativeText style={styles.guestText}>{t("planes.plan.guestNotice")}</NativeText>
            </View>
          ) : null}
          {plan.hiddenByAuthor ? (
            <View style={styles.guest}>
              <Icon name="alert-triangle" size={iconSize.text} color={colors.warning} />
              <NativeText style={styles.guestText}>{t("planes.plan.hidden")}</NativeText>
            </View>
          ) : null}
          <NativeText accessibilityRole="header" style={styles.title}>
            {plan.title}
          </NativeText>
          <View style={styles.author}>
            <Avatar name={plan.author.name} />
            <View style={styles.authorTexts}>
              <NativeText style={styles.authorName}>{plan.author.name}</NativeText>
              <NativeText style={styles.authorBy}>{byline}</NativeText>
            </View>
          </View>
          <View style={styles.stats}>
            <StatTile
              value={t("planes.plan.days", { count: plan.days })}
              label={t("planes.plan.stops", { count: plan.stops })}
            />
            <StatTile
              value={t(`planes.plan.prices.${planPriceLevel(plan)}`)}
              label={t("planes.plan.priceHint")}
            />
            <StatTile
              value={t(`planes.plan.paces.${plan.pace}`)}
              label={t("planes.plan.paceHint")}
            />
          </View>
          <NativeText style={styles.summary}>{plan.summary}</NativeText>

          {hasMedia ? (
            <>
              <View style={styles.sectionRow}>
                <NativeText accessibilityRole="header" style={styles.section}>
                  {t("planes.plan.media")}
                </NativeText>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("planes.plan.seeAll")}
                  onPress={() => {
                    router.push(`/planes/${plan.id}/galeria`);
                  }}
                  style={styles.link}
                >
                  <NativeText style={styles.linkText}>{t("planes.plan.seeAll")}</NativeText>
                </Pressable>
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.strip}
              >
                {strip.map((item, position) => {
                  const last = position === STRIP_TILES - 1 && hiddenCount > 0;
                  return (
                    <MediaTile
                      key={item.media.id}
                      item={mediaItem(
                        plan.id,
                        item.media,
                        "thumb",
                        savedThumb(plan.id, item.media.id),
                      )}
                      style={styles.stripTile}
                      onPress={() => {
                        if (last) router.push(`/planes/${plan.id}/galeria`);
                        else openMedia(item.media.id);
                      }}
                    >
                      {last ? (
                        <View style={styles.more}>
                          <NativeText style={styles.moreText}>
                            {t("planes.plan.more", { count: hiddenCount })}
                          </NativeText>
                        </View>
                      ) : null}
                    </MediaTile>
                  );
                })}
              </ScrollView>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("planes.plan.withPhotos")}
                onPress={() => {
                  router.push(`/planes/${plan.id}/con-fotos`);
                }}
                style={styles.link}
              >
                <NativeText style={styles.linkText}>{t("planes.plan.withPhotos")}</NativeText>
              </Pressable>
            </>
          ) : null}

          <NativeText accessibilityRole="header" style={styles.section}>
            {t("planes.plan.includes")}
          </NativeText>
          <View style={styles.includes}>
            <Include text={t("planes.plan.include.itinerary")} />
            {hasMedia ? <Include text={t("planes.plan.include.media")} /> : null}
            <Include text={t("planes.plan.include.trip")} />
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("planes.plan.addToTrip")}
            onPress={() => {
              accountAction("usar", `/planes/${plan.id}/usar`);
            }}
            style={styles.link}
          >
            <NativeText style={styles.linkText}>{t("planes.plan.addToTrip")}</NativeText>
          </Pressable>

          <Fact label={t("planes.plan.forWhom")} text={plan.forWhom} />
          <Fact label={t("planes.plan.bestTime")} text={plan.bestTime} />
          {plan.budgetPerDayEur === null ? null : (
            <Fact
              label={t("planes.plan.budget")}
              text={t("planes.plan.budgetValue", { amount: plan.budgetPerDayEur })}
            />
          )}
          {plan.tips.length === 0 ? null : (
            <>
              <NativeText accessibilityRole="header" style={styles.section}>
                {t("planes.plan.tips")}
              </NativeText>
              <View style={styles.includes}>
                {plan.tips.map((tip) => (
                  <Include key={tip} text={tip} />
                ))}
              </View>
            </>
          )}

          <NativeText accessibilityRole="header" style={styles.section}>
            {t("planes.plan.itinerary")}
          </NativeText>
          {plan.itinerary.map((day) => (
            <DayBlock key={day.day} plan={plan} day={day} />
          ))}
        </View>
      </ScrollView>
      <View style={styles.footer}>
        <Button
          label={guest ? t("planes.plan.createToSave") : t("planes.plan.saveCta")}
          onPress={save}
        />
      </View>
    </View>
  );
}

function Include({ text }: { text: string }) {
  return (
    <View style={styles.include}>
      <Icon name="check" size={iconSize.text} color={colors.accent} />
      <NativeText style={styles.includeText}>{text}</NativeText>
    </View>
  );
}

function Fact({ label, text }: { label: string; text: string }) {
  if (text === "") return null;
  return (
    <View style={styles.fact}>
      <NativeText style={styles.factLabel}>{label}</NativeText>
      <NativeText style={styles.factText}>{text}</NativeText>
    </View>
  );
}

function DayBlock({ plan, day }: { plan: PlanDetail; day: PlanDay }) {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <View style={styles.day}>
      <NativeText style={styles.dayTitle}>
        {t("planes.plan.day", { day: day.day, title: day.title })}
      </NativeText>
      {day.excursion === null ? null : (
        <View style={styles.excursion}>
          <NativeText style={styles.excursionTitle}>
            {t("planes.plan.excursion", { destination: day.excursion.destination })}
          </NativeText>
          <NativeText style={styles.excursionDetail}>
            {t("planes.plan.excursionDetail", {
              minutes: day.excursion.minutesOneWay,
              mode: t(`planes.plan.excursionModes.${day.excursion.mode}`),
            })}
          </NativeText>
          <NativeText style={styles.excursionWhy}>{day.excursion.why}</NativeText>
        </View>
      )}
      {day.stops.map((stop) => (
        <StopRow
          key={stop.id}
          stop={stop}
          onPress={() => {
            router.push(`/planes/${plan.id}/parada/${stop.id}`);
          }}
        />
      ))}
    </View>
  );
}

function StopRow({ stop, onPress }: { stop: PlanStop; onPress: () => void }) {
  const { t } = useTranslation();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("planes.plan.openStop", { name: stop.name })}
      onPress={onPress}
      style={styles.stop}
    >
      <NativeText style={styles.stopTime}>{stop.time}</NativeText>
      <View style={styles.stopBody}>
        <NativeText style={styles.stopName}>{stop.name}</NativeText>
        {stop.isHiddenGem ? (
          <NativeText style={styles.gem}>{t("planes.plan.gem")}</NativeText>
        ) : null}
      </View>
      <NativeText style={styles.stopPrice}>{t(`planes.plan.prices.${stop.priceLevel}`)}</NativeText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  content: { paddingBottom: spacing.xl },
  hero: { height: HERO_HEIGHT },
  noPhotos: { flex: 1, alignItems: "center", justifyContent: "center" },
  city: { ...typography.display, color: colors.white },
  back: { position: "absolute", top: spacing.lg, left: spacing.lg },
  bookmark: { position: "absolute", top: spacing.lg, right: spacing.lg },
  sheet: {
    marginTop: -SHEET_OVERLAP,
    borderTopLeftRadius: SHEET_RADIUS,
    borderTopRightRadius: SHEET_RADIUS,
    backgroundColor: colors.background,
    paddingTop: spacing.lg3,
    paddingHorizontal: spacing.lg3,
    gap: spacing.md,
  },
  guest: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.warningLight,
    borderRadius: radius.input,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  guestText: { ...typography.captionStrong, color: colors.warning, flex: 1 },
  title: { ...typography.largeTitle, color: colors.text },
  author: { flexDirection: "row", alignItems: "center", gap: spacing.sm2 },
  authorTexts: { flex: 1 },
  authorName: { ...typography.label, color: colors.text },
  authorBy: { ...typography.captionSmall, color: colors.textSecondary },
  stats: { flexDirection: "row", gap: spacing.sm },
  summary: { ...typography.secondary, color: colors.textBody },
  sectionRow: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" },
  section: { ...typography.headline, fontSize: 18, lineHeight: 20, color: colors.text },
  link: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
  linkText: { ...typography.bodySmall, fontWeight: "600", color: colors.accent },
  strip: { gap: spacing.xs2 },
  stripTile: { width: STRIP_TILE, height: STRIP_TILE, borderRadius: radius.input },
  more: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(16,35,31,.55)",
    alignItems: "center",
    justifyContent: "center",
  },
  moreText: { ...typography.bodyStrong, color: colors.white },
  includes: { gap: spacing.xs2 },
  include: { flexDirection: "row", alignItems: "center", gap: spacing.sm2 },
  includeText: { ...typography.secondary, color: colors.text, flex: 1 },
  fact: {
    backgroundColor: colors.white,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.xxs,
  },
  factLabel: { ...typography.labelSmall, color: colors.accent },
  factText: { ...typography.secondary, color: colors.textBody },
  day: { gap: spacing.xs2 },
  dayTitle: { ...typography.monthTitle, color: colors.text, marginTop: spacing.xs },
  excursion: {
    backgroundColor: colors.accentLight,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.xxs,
  },
  excursionTitle: { ...typography.label, color: colors.accentDark },
  excursionDetail: { ...typography.captionSmall, color: colors.accentDark },
  excursionWhy: { ...typography.caption, color: colors.textBody },
  stop: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: 44,
    backgroundColor: colors.white,
    borderRadius: radius.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm2,
  },
  stopTime: { ...typography.captionTinyStrong, color: colors.accent, width: 40 },
  stopBody: { flex: 1, gap: spacing.xxs },
  stopName: { ...typography.rowTitle, color: colors.text },
  gem: { ...typography.captionTinyStrong, color: colors.accent },
  stopPrice: { ...typography.captionSmall, color: colors.textSecondary },
  footer: {
    paddingTop: spacing.md,
    paddingHorizontal: spacing.lg3,
    paddingBottom: spacing.lg,
    backgroundColor: colors.white,
    borderTopWidth: borderWidth.thin,
    borderTopColor: colors.border,
  },
});
