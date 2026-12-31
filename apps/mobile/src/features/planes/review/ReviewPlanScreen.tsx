import {
  borderWidth,
  Button,
  CircleIconButton,
  colors,
  coverGradientFor,
  coverGradientPoints,
  radius,
  spacing,
  typography,
} from "@app/ui";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Modal, ScrollView, StyleSheet, Text as NativeText, View } from "react-native";
import { useGoBack } from "../../../navigation/useGoBack";
import { useSession } from "../../identidad";
import { MediaCarousel, MediaTile, MediaViewer } from "../../medios";
import { NeedsNetwork, OfflineBanner, useIsOnline } from "../../sinconexion";
import { StateScreen } from "../../sistema";
import { ApiFailure } from "../../viajes";
import {
  formatMinutes,
  mediaItem,
  orderedMedia,
  planPriceLevel,
  type PlanMediaItem,
  viewerMedia,
} from "../planMedia";
import { Avatar, ExcursionBox, Fact, Include, StatTile } from "../planParts";
import type { PlanDetail } from "../api";
import type { ReviewPlan } from "./api";
import { approveInput, badgeBlockKey, type BadgeDecision, BadgeSection } from "./BadgeSection";
import { useReviewActions, useReviewPlan } from "./hooks";
import { RejectSheet } from "./RejectSheet";
import { ReviewError } from "./ReviewError";

// Las medidas de la ficha del plan: portada de 210 que la hoja tapa 24, y cuadros de 82.
const HERO_HEIGHT = 210;
const SHEET_OVERLAP = spacing.xl;
const TILE = 82;

/**
 * Un plan enviado, como lo verá el viajero (la ficha del plan, con las paradas desplegadas y sus
 * fotos marcadas «con permiso» o «difuminada»), y «Aprobar» o «Rechazar». Si el autor pide «Plan
 * probado», al final van sus pruebas y la decisión de la insignia, que se toma aparte del plan:
 * sin ella no se puede aprobar. No hay boceto. Las fotos van con la sesión: sin aprobar solo las
 * ven su autor y quien revisa. Necesita conexión.
 */
export function ReviewPlanScreen({ planId }: { planId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const online = useIsOnline();
  const query = useReviewPlan(planId);
  if (query.data !== undefined) return <Review plan={query.data} />;
  const retry = { label: t("state.retry"), onPress: () => void query.refetch() };
  if (!online) return <StateScreen kind="offline" primary={retry} />;
  if (query.error instanceof ApiFailure && query.error.status === 404) {
    return (
      <StateScreen
        kind="error"
        title={t("planes.mine.notFoundTitle")}
        message={t("planes.review.notFoundBody")}
        primary={{
          label: t("planes.review.toQueue"),
          onPress: () => {
            router.dismissTo("/revision");
          },
        }}
      />
    );
  }
  return query.isError ? (
    <StateScreen kind="error" primary={retry} />
  ) : (
    <StateScreen kind="loading" />
  );
}

function Review({ plan }: { plan: ReviewPlan }) {
  const { t } = useTranslation();
  const router = useRouter();
  const goBack = useGoBack("/revision");
  const online = useIsOnline();
  const { session } = useSession();
  const actions = useReviewActions(plan.id);
  const [rejecting, setRejecting] = useState(false);
  const [viewing, setViewing] = useState<number | null>(null);
  const [badge, setBadge] = useState<BadgeDecision>({ grant: null, reason: "" });
  const badgeBlock = badgeBlockKey(plan.badge, badge);
  const headers = { Authorization: `Bearer ${session?.accessToken ?? ""}` };
  // En un plan enviado el ritmo y los niveles de precio vienen siempre.
  const detail = plan as unknown as PlanDetail;
  const media = orderedMedia(detail);
  const people = new Map(plan.media.map((item) => [item.id, item.people]));
  const markOf = (mediaId: string) => {
    const mode = people.get(mediaId);
    if (mode === "permission") return t("planes.review.marks.permission");
    return mode === "blurred" ? t("planes.review.marks.blurred") : null;
  };
  const open = (mediaId: string) => {
    setViewing(media.findIndex((item) => item.media.id === mediaId));
  };
  const leave = async (decide: () => Promise<boolean>) => {
    if (await decide()) router.dismissTo("/revision");
  };
  const at = (index: number) => media[index] as PlanMediaItem;

  return (
    <View style={styles.screen}>
      <ScrollView style={styles.flex} contentContainerStyle={styles.content}>
        <View style={styles.hero}>
          {media.length > 0 ? (
            <MediaCarousel
              media={media.map((item) => mediaItem(plan.id, item.media, "full", null, headers))}
              height={HERO_HEIGHT}
              counter="bottom"
              dots={false}
              bottomInset={SHEET_OVERLAP}
              onOpen={(item) => {
                open(item.id);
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
        </View>
        <View style={styles.sheet}>
          <OfflineBanner />
          <NativeText accessibilityRole="header" style={styles.title}>
            {plan.title}
          </NativeText>
          <View style={styles.author}>
            <Avatar name={plan.author.name} />
            <NativeText style={styles.authorName}>{plan.author.name}</NativeText>
          </View>
          <View style={styles.stats}>
            <StatTile
              value={t("planes.plan.days", { count: plan.days })}
              label={t("planes.plan.stops", { count: plan.stops })}
            />
            <StatTile
              value={t(`planes.plan.prices.${planPriceLevel(detail)}`)}
              label={t("planes.plan.priceHint")}
            />
            <StatTile
              value={t(`planes.plan.paces.${detail.pace}`)}
              label={t("planes.plan.paceHint")}
            />
          </View>
          <NativeText style={styles.summary}>{plan.summary}</NativeText>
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
              {plan.tips.map((tip) => (
                <Include key={tip} text={tip} />
              ))}
            </>
          )}
          <NativeText accessibilityRole="header" style={styles.section}>
            {t("planes.plan.itinerary")}
          </NativeText>
          {detail.itinerary.map((day) => (
            <View key={day.day} style={styles.day}>
              <NativeText style={styles.dayTitle}>
                {t("planes.plan.day", { day: day.day, title: day.title })}
              </NativeText>
              {day.excursion === null ? null : <ExcursionBox excursion={day.excursion} />}
              {day.stops.map((stop) => (
                <View key={stop.id} style={styles.stop}>
                  <NativeText style={styles.stopTime}>{stop.time}</NativeText>
                  <NativeText style={styles.stopName}>{stop.name}</NativeText>
                  <NativeText style={styles.stopMeta}>
                    {[
                      stop.kind,
                      stop.neighborhood,
                      formatMinutes(stop.durationMinutes),
                      t(`planes.plan.prices.${stop.priceLevel}`),
                      stop.isHiddenGem ? t("planes.plan.gem") : "",
                    ]
                      .filter((part) => part !== "")
                      .join(" · ")}
                  </NativeText>
                  <NativeText style={styles.stopText}>{stop.whatToDo}</NativeText>
                  {stop.tip === null ? null : (
                    <NativeText style={styles.stopTip}>{stop.tip}</NativeText>
                  )}
                  {stop.travelToNext?.note ? (
                    <NativeText style={styles.stopText}>
                      {t("planes.review.travelNote", { note: stop.travelToNext.note })}
                    </NativeText>
                  ) : null}
                  <View style={styles.tiles}>
                    {media
                      .filter((item) => item.stop?.id === stop.id)
                      .map((item) => {
                        const mark = markOf(item.media.id);
                        return (
                          <View key={item.media.id} style={styles.tileBox}>
                            <MediaTile
                              item={mediaItem(plan.id, item.media, "thumb", null, headers)}
                              style={styles.tile}
                              onPress={() => {
                                open(item.media.id);
                              }}
                            />
                            {mark === null ? null : (
                              <NativeText style={styles.mark}>{mark}</NativeText>
                            )}
                          </View>
                        );
                      })}
                  </View>
                </View>
              ))}
            </View>
          ))}
          <BadgeSection badge={plan.badge} decision={badge} onChange={setBadge} />
        </View>
      </ScrollView>
      <View style={styles.footer}>
        {rejecting ? null : <ReviewError status={actions.failed} />}
        <View style={styles.actions}>
          <View style={styles.flex}>
            <Button
              variant="secondary"
              label={t("planes.review.reject")}
              disabled={!online || actions.busy}
              onPress={() => {
                setRejecting(true);
              }}
            />
          </View>
          <View style={styles.flex}>
            <Button
              label={t("planes.review.approve")}
              disabled={!online || actions.busy || badgeBlock !== null}
              disabledReason={badgeBlock === null ? undefined : t(badgeBlock)}
              onPress={() => void leave(() => actions.approve(approveInput(plan.badge, badge)))}
            />
          </View>
        </View>
        <NeedsNetwork />
      </View>
      {rejecting ? (
        <RejectSheet
          plan={plan}
          busy={actions.busy}
          error={<ReviewError status={actions.failed} />}
          onClose={() => {
            setRejecting(false);
          }}
          onReject={(input) => void leave(() => actions.reject(input))}
        />
      ) : null}
      {viewing === null ? null : (
        <Modal
          animationType="fade"
          onRequestClose={() => {
            setViewing(null);
          }}
        >
          <MediaViewer
            media={media.map((item) => viewerMedia(plan.id, item.media, headers))}
            start={viewing}
            onClose={() => {
              setViewing(null);
            }}
            position={(index) =>
              `${String(index + 1)} / ${String(media.length)} · ${t("planes.withPhotos.day", { day: at(index).day?.day ?? 1 })}`
            }
            title={(index) => at(index).stop?.name}
            byline={(index) => markOf(at(index).media.id) ?? ""}
          />
        </Modal>
      )}
    </View>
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
  sheet: {
    marginTop: -SHEET_OVERLAP,
    borderTopLeftRadius: radius.pill,
    borderTopRightRadius: radius.pill,
    backgroundColor: colors.background,
    paddingTop: spacing.lg3,
    paddingHorizontal: spacing.lg3,
    gap: spacing.md,
  },
  title: { ...typography.largeTitle, color: colors.text },
  author: { flexDirection: "row", alignItems: "center", gap: spacing.sm2 },
  authorName: { ...typography.label, color: colors.text, flex: 1 },
  stats: { flexDirection: "row", gap: spacing.sm },
  summary: { ...typography.secondary, color: colors.textBody },
  section: { ...typography.headline, fontSize: 18, lineHeight: 20, color: colors.text },
  day: { gap: spacing.xs2 },
  dayTitle: { ...typography.monthTitle, color: colors.text, marginTop: spacing.xs },
  stop: {
    backgroundColor: colors.white,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.xxs,
  },
  stopTime: { ...typography.captionTinyStrong, color: colors.accent },
  stopName: { ...typography.optionTitle, color: colors.text },
  stopMeta: { ...typography.captionSmall, color: colors.textSecondary },
  stopText: { ...typography.secondary, color: colors.textBody },
  stopTip: { ...typography.caption, color: colors.textBody },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs2, marginTop: spacing.xs },
  tileBox: { width: TILE, gap: spacing.xxs },
  tile: { width: TILE, height: TILE, borderRadius: radius.input },
  mark: { ...typography.captionTinyStrong, color: colors.accent, textAlign: "center" },
  footer: {
    paddingTop: spacing.md,
    paddingHorizontal: spacing.lg3,
    paddingBottom: spacing.lg,
    backgroundColor: colors.white,
    borderTopWidth: borderWidth.thin,
    borderTopColor: colors.border,
    gap: spacing.sm,
  },
  actions: { flexDirection: "row", gap: spacing.sm },
});
