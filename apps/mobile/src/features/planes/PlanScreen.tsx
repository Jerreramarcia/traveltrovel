import {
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
import { Fragment, type ReactNode, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, StyleSheet, Text as NativeText, View } from "react-native";
import { useToast } from "../../lib/toast";
import { useGoBack } from "../../navigation/useGoBack";
import { TextAction, VerifiedTag } from "../../ui";
import { MediaCarousel, MediaTile } from "../medios";
import { getNetwork } from "../sinconexion";
import type { PlanDay, PlanDetail, PlanStop } from "./api";
import {
  Avatar,
  creatorHref,
  ExcursionBox,
  Fact,
  Include,
  needAccountHref,
  reportHref,
  StatTile,
  useAccountAction,
} from "./planParts";
import { FeatureAction } from "./review/FeatureAction";
import { useSavedThumb } from "./offline";
import { PlanFooter } from "./PlanFooter";
import { orderedMedia, planPriceLevel } from "./planMedia";
import { type PlanView, viewMedia } from "./publish/draftPreview";
import { useIsGuest } from "./useIsGuest";
import { useIsMine } from "./useIsMine";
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
 * excursiones y consejos. El pie tiene «Usar este plan» y el marcador (boceto PlanUsar). Sin cuenta
 * se lee igual, con el aviso; guardar y usar piden cuenta.
 * Bajo el título va la nota y, al final, las reseñas; las dos son de `comunidad` y las pone la ruta.
 * Junto al autor, «Plan probado» si lo tiene (boceto Plan), que abre su explicación. Los precios de
 * pago, «Comprar» y el ajuste a fechas del boceto son de otras fases y no se pintan. Al final,
 * «Denunciar este plan» (boceto Plan), salvo en los míos; sin cuenta lleva a «Crea tu cuenta».
 * Necesita conexión.
 */
export function PlanScreen(props: PlanScreenProps) {
  if (props.mode === "preview") {
    return <Plan plan={props.plan} onClose={props.onClose} onSetSaved={nothing} />;
  }
  const { planId, onSetSaved, rating, reviews } = props;
  return (
    <WithPlan planId={planId}>
      {(plan) => <Plan plan={plan} onSetSaved={onSetSaved} rating={rating} reviews={reviews} />}
    </WithPlan>
  );
}

/**
 * `preview` pinta un plan que ya se tiene (el borrador al publicar): sin usarlo ni guardarlo, sin
 * enlaces a pantallas del plan y sin pedir nada público.
 */
type PlanScreenProps =
  | {
      mode?: "live";
      planId: string;
      onSetSaved: SetSaved;
      /** La nota compacta bajo el título, que abre Reseñas (de `comunidad`: `planes` no la importa). */
      rating?: ReactNode;
      /** El bloque «Reseñas», al final de la ficha (de `comunidad`). */
      reviews?: ReactNode;
    }
  | { mode: "preview"; plan: PlanView; onClose: () => void };

const nothing: SetSaved = () => Promise.resolve();

/** Guarda o quita el plan de guardados. Lo pone la ruta: `planes` no importa `guardados`. */
type SetSaved = (saved: boolean) => Promise<unknown>;

/** Alterna guardado sin salir de la ficha; sin cuenta, la pide (y al volver se guarda). */
function useToggleSave(plan: PlanDetail, onSetSaved: SetSaved) {
  const { t } = useTranslation();
  const router = useRouter();
  const toast = useToast();
  const guest = useIsGuest();
  const accountAction = useAccountAction(plan.id);
  const busy = useRef(false);
  const toggle = async () => {
    const save = !plan.saved;
    busy.current = true;
    try {
      await onSetSaved(save);
      if (save) {
        toast.show({
          message: t("planes.plan.savedToast"),
          action: {
            label: t("planes.plan.addToList"),
            onPress: () => {
              router.push("/guardados?pestana=listas");
            },
          },
        });
      }
    } catch {
      const failed = save ? "planes.plan.saveError" : "planes.plan.unsaveError";
      toast.show({ message: t(getNetwork().online ? failed : "sinconexion.needsNetwork") });
    } finally {
      busy.current = false;
    }
  };
  return () => {
    if (guest) accountAction("guardar", `/planes/${plan.id}/guardado`);
    else if (!busy.current) void toggle();
  };
}

function Plan({
  plan,
  onSetSaved,
  onClose,
  rating,
  reviews,
}: {
  plan: PlanView;
  onSetSaved: SetSaved;
  rating?: ReactNode;
  reviews?: ReactNode;
  /** Solo en la vista previa: la cierra. */
  onClose?: () => void;
}) {
  const preview = onClose !== undefined;
  const { t } = useTranslation();
  const router = useRouter();
  const goBack = useGoBack("/descubrir");
  const guest = useIsGuest() && !preview;
  const accountAction = useAccountAction(plan.id);
  const savedThumb = useSavedThumb();
  const media = orderedMedia(plan);
  const hasMedia = media.length > 0;
  const toggleSave = useToggleSave(plan, onSetSaved);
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
  const authorLink = preview ? null : plan.author.profileLink;
  const mine = useIsMine(plan.author.profileLink?.profileId);
  const strip = media.slice(0, STRIP_TILES);
  const hiddenCount = media.length - STRIP_TILES + 1;

  return (
    <View style={styles.screen}>
      <ScrollView style={styles.flex} contentContainerStyle={styles.content}>
        <View style={styles.hero}>
          {hasMedia ? (
            <MediaCarousel
              testID="plan-hero"
              media={media.map((item) => viewMedia(plan, item.media, "full"))}
              height={HERO_HEIGHT}
              counter="bottom"
              dots={false}
              bottomInset={SHEET_OVERLAP}
              {...(preview
                ? {}
                : {
                    onOpen: (item: { id: string }) => {
                      openMedia(item.id);
                    },
                  })}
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
              accessibilityLabel={t(
                preview ? "planes.publish.review.closePreview" : "planes.plan.back",
              )}
              onPress={onClose ?? goBack}
            />
          </View>
          {preview ? null : (
            <View style={styles.bookmark}>
              <CircleIconButton
                icon="bookmark"
                variant="onDark"
                {...(plan.saved ? { fill: colors.text } : {})}
                accessibilityLabel={t(plan.saved ? "planes.plan.unsave" : "planes.plan.save")}
                onPress={toggleSave}
              />
            </View>
          )}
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
          <View style={styles.free}>
            <NativeText style={styles.freeText}>{t("planes.plan.prices.gratis")}</NativeText>
          </View>
          <NativeText accessibilityRole="header" style={styles.title}>
            {plan.title}
          </NativeText>
          {rating}
          <View style={styles.author}>
            {/* Con página (no en los planes de la app), el autor lleva a ella; en la vista previa, no. */}
            <Pressable
              {...(authorLink === null
                ? {}
                : {
                    accessibilityRole: "button" as const,
                    accessibilityLabel: t("planes.card.author", { name: plan.author.name }),
                  })}
              disabled={authorLink === null}
              onPress={() => {
                if (authorLink !== null) router.push(creatorHref(authorLink));
              }}
              style={styles.authorLink}
            >
              <Avatar name={plan.author.name} />
              <View style={styles.authorTexts}>
                <NativeText style={styles.authorName}>{plan.author.name}</NativeText>
                <NativeText style={styles.authorBy}>{byline}</NativeText>
              </View>
            </Pressable>
            {plan.verified ? (
              // En una vista: la etiqueta se alinea arriba y aquí va centrada con el autor.
              <View>
                <VerifiedTag
                  onPress={() => {
                    router.push("/plan-probado");
                  }}
                />
              </View>
            ) : null}
          </View>
          {plan.hiddenByAuthor || preview ? null : (
            <FeatureAction planId={plan.id} featured={plan.featured} />
          )}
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
                {preview ? null : (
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
                )}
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
                      item={viewMedia(
                        plan,
                        item.media,
                        "thumb",
                        savedThumb(plan.id, item.media.id),
                      )}
                      style={styles.stripTile}
                      {...(preview
                        ? {}
                        : {
                            onPress: () => {
                              if (last) router.push(`/planes/${plan.id}/galeria`);
                              else openMedia(item.media.id);
                            },
                          })}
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
              {preview ? null : (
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
              )}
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
            <DayBlock key={day.day} plan={plan} day={day} preview={preview} />
          ))}
          {reviews}
          {preview || mine !== false ? null : (
            <View style={styles.report}>
              <TextAction
                label={t("planes.plan.report")}
                size="small"
                tone="muted"
                onPress={() => {
                  router.push(
                    guest
                      ? needAccountHref(plan.id, "denunciar")
                      : reportHref(plan.id, "plan", plan.id),
                  );
                }}
              />
            </View>
          )}
        </View>
      </ScrollView>
      {preview ? null : (
        <PlanFooter
          saved={plan.saved}
          onToggleSave={toggleSave}
          onUse={() => {
            accountAction("usar", `/planes/${plan.id}/usar`);
          }}
        />
      )}
    </View>
  );
}

function DayBlock({ plan, day, preview }: { plan: PlanView; day: PlanDay; preview: boolean }) {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <View style={styles.day}>
      <NativeText style={styles.dayTitle}>
        {t("planes.plan.day", { day: day.day, title: day.title })}
      </NativeText>
      {day.excursion === null ? null : <ExcursionBox excursion={day.excursion} />}
      {day.stops.map((stop) => (
        <Fragment key={stop.id}>
          <StopRow
            stop={stop}
            priced={!plan.unpriced?.includes(stop.id)}
            {...(preview
              ? {}
              : {
                  onPress: () => {
                    router.push(`/planes/${plan.id}/parada/${stop.id}`);
                  },
                })}
          />
          {!stop.travelToNext?.note ? null : (
            <NativeText style={styles.legNote}>{stop.travelToNext.note}</NativeText>
          )}
        </Fragment>
      ))}
    </View>
  );
}

function StopRow({
  stop,
  priced,
  onPress,
}: {
  stop: PlanStop;
  priced: boolean;
  /** Sin él la fila solo informa (vista previa). */
  onPress?: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Pressable
      {...(onPress === undefined
        ? {}
        : {
            accessibilityRole: "button" as const,
            accessibilityLabel: t("planes.plan.openStop", { name: stop.name }),
            onPress,
          })}
      disabled={onPress === undefined}
      style={styles.stop}
    >
      <NativeText style={styles.stopTime}>{stop.time}</NativeText>
      <View style={styles.stopBody}>
        <NativeText style={styles.stopName}>{stop.name}</NativeText>
        {stop.isHiddenGem ? (
          <NativeText style={styles.gem}>{t("planes.plan.gem")}</NativeText>
        ) : null}
      </View>
      {priced ? (
        <NativeText style={styles.stopPrice}>
          {t(`planes.plan.prices.${stop.priceLevel}`)}
        </NativeText>
      ) : null}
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
  authorLink: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm2,
    minHeight: 44,
  },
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
  day: { gap: spacing.xs2 },
  dayTitle: { ...typography.monthTitle, color: colors.text, marginTop: spacing.xs },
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
  free: {
    alignSelf: "flex-start",
    backgroundColor: colors.accentLight,
    borderRadius: radius.sm,
    paddingVertical: spacing.xxs,
    paddingHorizontal: spacing.sm2,
    marginBottom: -spacing.xs,
  },
  freeText: { ...typography.captionStrong, color: colors.accentDark },
  report: { alignSelf: "flex-start", marginTop: spacing.xs },
  legNote: { ...typography.caption, color: colors.textSecondary, paddingLeft: spacing.sm2 },
});
