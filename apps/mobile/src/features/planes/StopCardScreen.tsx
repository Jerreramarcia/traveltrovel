import {
  borderWidth,
  Button,
  CircleIconButton,
  colors,
  controlHeight,
  coverGradientFor,
  coverGradientPoints,
  Icon,
  iconSize,
  layout,
  radius,
  spacing,
  typography,
} from "@app/ui";
import { LinearGradient } from "expo-linear-gradient";
import { type Href, useRouter } from "expo-router";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, StyleSheet, Text as NativeText, View } from "react-native";
import { useToast } from "../../lib/toast";
import { useGoBack } from "../../navigation/useGoBack";
import { MediaCarousel } from "../medios";
import { getNetwork, NeedsNetwork, useIsOnline } from "../sinconexion";
import { StateScreen } from "../sistema";
import { openInMaps } from "../viajes";
import type { PlanDetail, PlanStop } from "./api";
import {
  countMedia,
  findPlanStop,
  formatMinutes,
  formatSpan,
  mediaItem,
  orderedMedia,
} from "./planMedia";
import { Avatar, useAccountAction, useCountsText } from "./planParts";
import { useIsGuest } from "./useIsGuest";
import { WithPlan } from "./WithPlan";

const SHEET_OVERLAP = spacing.xl;
const ICON_CIRCLE = controlHeight.compact;

/**
 * Tarjeta de una parada de un plan (boceto Main): su portada con las fotos y vídeos de esa
 * parada, horario, duración y precio, el consejo de quien hizo el plan, qué hacer y cómo llegar.
 * Se puede añadir al día de un viaje y abrir en Mapas. Al final, «Avisar de un cambio», que pone la
 * ruta (es de `comunidad`). «Reservar», el aviso de afiliación y «Plan probado» del boceto son de
 * otra fase y no se pintan.
 */
export function StopCardScreen({
  planId,
  stopId,
  addToDay = false,
  onSaveStop,
  notice,
}: {
  planId: string;
  stopId: string;
  /** Guarda esta parada como lugar. Lo pone la ruta: `planes` no importa `guardados`. */
  onSaveStop: () => Promise<unknown>;
  /** Se vuelve de entrar para añadirla a un día: abre la hoja sobre la tarjeta. */
  addToDay?: boolean;
  /** «Avisar de un cambio» de esta parada, con su nombre (de `comunidad`: `planes` no la importa). */
  notice?: (stopName: string) => ReactNode;
}) {
  return (
    <WithPlan planId={planId}>
      {(plan) => (
        <Card
          plan={plan}
          stopId={stopId}
          addToDay={addToDay}
          onSaveStop={onSaveStop}
          notice={notice}
        />
      )}
    </WithPlan>
  );
}

/** Abre «Añadir a mi día» una sola vez y quita la marca de la dirección; sin sesión, nada. */
function useOpenAddToDay(planId: string, stopId: string, requested: boolean) {
  const router = useRouter();
  const guest = useIsGuest();
  const open = requested && !guest;
  useEffect(() => {
    if (!open) return;
    router.setParams({ anadir: undefined });
    router.push(`/planes/${planId}/a-mi-dia?parada=${stopId}` as Href);
  }, [open, planId, stopId, router]);
}

function Card({
  plan,
  stopId,
  addToDay,
  onSaveStop,
  notice,
}: {
  plan: PlanDetail;
  stopId: string;
  addToDay: boolean;
  onSaveStop: () => Promise<unknown>;
  notice: ((stopName: string) => ReactNode) | undefined;
}) {
  const { t } = useTranslation();
  useOpenAddToDay(plan.id, stopId, addToDay);
  const goBack = useGoBack(`/planes/${plan.id}`);
  const { day, stop } = findPlanStop(plan, stopId) ?? {};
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
  const index = day.stops.indexOf(stop);
  return (
    <Details
      onSaveStop={onSaveStop}
      plan={plan}
      stop={stop}
      dayNumber={day.day}
      index={index}
      total={day.stops.length}
      previous={index === 0 ? null : (day.stops[index - 1] ?? null)}
      notice={notice?.(stop.name)}
    />
  );
}

function Details({
  plan,
  stop,
  dayNumber,
  index,
  total,
  previous,
  onSaveStop,
  notice,
}: {
  onSaveStop: () => Promise<unknown>;
  notice: ReactNode;
  plan: PlanDetail;
  stop: PlanStop;
  dayNumber: number;
  index: number;
  total: number;
  previous: PlanStop | null;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const goBack = useGoBack(`/planes/${plan.id}`);
  const accountAction = useAccountAction(plan.id);
  const countsText = useCountsText();
  const online = useIsOnline();
  const [openError, setOpenError] = useState(false);
  const toast = useToast();
  const guest = useIsGuest();
  const saving = useRef(false);
  const saveStop = async () => {
    saving.current = true;
    try {
      await onSaveStop();
      toast.show({
        message: t("planes.stop.savedToast"),
        action: {
          label: t("planes.plan.addToList"),
          onPress: () => {
            router.push("/guardados?pestana=listas");
          },
        },
      });
    } catch {
      toast.show({
        message: t(getNetwork().online ? "planes.stop.saveError" : "sinconexion.needsNetwork"),
      });
    } finally {
      saving.current = false;
    }
  };
  const media = orderedMedia(plan).filter((item) => item.stop?.id === stop.id);
  const counts = countMedia(media.map((item) => item.media));
  const pill = countsText(counts, "dot");
  const arrival =
    previous?.travelToNext == null
      ? stop.neighborhood
      : t("planes.stop.from", {
          mode: t(`planes.stop.travelModes.${previous.travelToNext.mode}`),
          from: previous.name,
          minutes: previous.travelToNext.minutes,
        });
  const kindLine = [stop.kind, stop.neighborhood].filter((part) => part !== "").join(" · ");

  const open = () => {
    setOpenError(false);
    openInMaps({ name: stop.name, lat: stop.lat, lng: stop.lng }).catch(() => {
      setOpenError(true);
    });
  };

  return (
    <View style={styles.screen}>
      <ScrollView style={styles.flex}>
        <View style={styles.hero}>
          {media.length > 0 ? (
            <MediaCarousel
              testID="stop-hero"
              media={media.map((item) => mediaItem(plan.id, item.media, "full"))}
              height={layout.stopHero}
              counter="bottom"
              dots={false}
              bottomInset={SHEET_OVERLAP}
              onOpen={(item) => {
                router.push(`/planes/${plan.id}/foto/${item.id}`);
              }}
            />
          ) : (
            <LinearGradient
              colors={coverGradientFor(stop.id)}
              start={coverGradientPoints.start}
              end={coverGradientPoints.end}
              style={styles.gradient}
            />
          )}
          <View style={styles.back}>
            <CircleIconButton
              icon="chevron-left"
              variant="onDark"
              accessibilityLabel={t("planes.stop.back")}
              onPress={goBack}
            />
          </View>
          <View style={styles.save}>
            <CircleIconButton
              icon="bookmark"
              variant="onDark"
              accessibilityLabel={t("planes.stop.saveStop")}
              onPress={() => {
                if (guest) {
                  accountAction("lugar", `/planes/${plan.id}/guardado?parada=${stop.id}`, stop.id);
                } else if (!saving.current) void saveStop();
              }}
            />
          </View>
          {pill === "" ? null : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={pill}
              onPress={() => {
                router.push(`/planes/${plan.id}/galeria?vista=lugar&parada=${stop.id}`);
              }}
              style={styles.pill}
            >
              <Icon name="image" size={iconSize.action} color={colors.white} />
              <NativeText style={styles.pillText}>{pill}</NativeText>
            </Pressable>
          )}
        </View>
        <View style={styles.sheet}>
          <NativeText style={styles.position}>
            {t("planes.stop.position", { day: dayNumber, index: index + 1, total })}
          </NativeText>
          <NativeText accessibilityRole="header" style={styles.title}>
            {stop.name}
          </NativeText>
          {kindLine === "" ? null : <NativeText style={styles.kind}>{kindLine}</NativeText>}
          <View style={styles.chips}>
            <Chip label={formatSpan(stop.time, stop.durationMinutes)} />
            <Chip label={formatMinutes(stop.durationMinutes)} />
            <Chip label={t(`planes.plan.prices.${stop.priceLevel}`)} />
            {stop.isHiddenGem ? <Chip label={t("planes.stop.gem")} accent /> : null}
          </View>
          {stop.tip === null ? null : (
            <View style={styles.card}>
              <View style={styles.tipHead}>
                <Avatar name={plan.author.name} size={28} />
                <NativeText style={styles.cardTitle}>
                  {t("planes.stop.tipFrom", { name: plan.author.name })}
                </NativeText>
              </View>
              <NativeText style={styles.cardBody}>{stop.tip}</NativeText>
            </View>
          )}
          {stop.whatToDo === "" ? null : (
            <View style={styles.card}>
              <NativeText style={styles.cardTitle}>{t("planes.stop.whatToDo")}</NativeText>
              <NativeText style={styles.cardBody}>{stop.whatToDo}</NativeText>
            </View>
          )}
          {arrival === "" ? null : (
            <View style={[styles.card, styles.cardRow]}>
              <View style={styles.cardIcon}>
                <Icon name="map-pin" size={iconSize.row} color={colors.accent} />
              </View>
              <View style={styles.cardTexts}>
                <NativeText style={styles.cardTitle}>{t("planes.stop.howToGet")}</NativeText>
                <NativeText style={styles.secondary}>{arrival}</NativeText>
                {!previous?.travelToNext?.note ? null : (
                  <NativeText style={styles.secondary}>{previous.travelToNext.note}</NativeText>
                )}
              </View>
            </View>
          )}
          {openError ? (
            <NativeText accessibilityRole="alert" style={styles.error}>
              {t("planes.stop.openError")}
            </NativeText>
          ) : null}
          {notice}
        </View>
      </ScrollView>
      <View style={styles.footer}>
        <View style={styles.footerSide}>
          <Button
            label={t("planes.stop.addToDay")}
            variant="secondary"
            onPress={() => {
              accountAction("usar", `/planes/${plan.id}/a-mi-dia?parada=${stop.id}`, stop.id);
            }}
          />
        </View>
        <View style={styles.footerMain}>
          <Button
            label={t("planes.stop.openInMaps")}
            disabled={!online}
            {...(online ? {} : { hint: t("sinconexion.needsNetwork") })}
            onPress={open}
          />
          <NeedsNetwork />
        </View>
      </View>
    </View>
  );
}

function Chip({ label, accent = false }: { label: string; accent?: boolean }) {
  return (
    <View style={[styles.chip, accent && styles.chipAccent]}>
      <NativeText style={[styles.chipLabel, accent && styles.chipLabelAccent]}>{label}</NativeText>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  hero: { height: layout.stopHero },
  gradient: { flex: 1 },
  back: { position: "absolute", top: spacing.lg, left: spacing.lg },
  save: { position: "absolute", top: spacing.lg, right: spacing.lg },
  pill: {
    position: "absolute",
    right: spacing.lg,
    top: spacing.lg + controlHeight.min + spacing.sm,
    minHeight: controlHeight.min,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs2,
    backgroundColor: colors.overlay,
    borderRadius: radius.chip,
    paddingHorizontal: spacing.md,
  },
  pillText: { ...typography.captionStrong, color: colors.white },
  sheet: {
    marginTop: -SHEET_OVERLAP,
    gap: spacing.md,
    paddingTop: spacing.lg3,
    paddingHorizontal: spacing.lg3,
    paddingBottom: spacing.xl,
    borderTopLeftRadius: radius.pill,
    borderTopRightRadius: radius.pill,
    backgroundColor: colors.background,
  },
  position: { ...typography.labelSmall, color: colors.accent },
  title: { ...typography.largeTitle, color: colors.text },
  kind: { ...typography.caption, color: colors.textSecondary },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  chip: {
    paddingVertical: spacing.xs2,
    paddingHorizontal: spacing.md,
    borderRadius: radius.lg,
    borderWidth: borderWidth.thin,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  chipAccent: { backgroundColor: colors.accentLight, borderColor: colors.accentLight },
  chipLabel: { ...typography.chipLabel, color: colors.text },
  chipLabelAccent: { color: colors.accentDark },
  card: {
    gap: spacing.xs,
    padding: spacing.md2,
    borderRadius: radius.md,
    backgroundColor: colors.white,
  },
  cardRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  cardIcon: {
    width: ICON_CIRCLE,
    height: ICON_CIRCLE,
    borderRadius: ICON_CIRCLE / 2,
    backgroundColor: colors.accentLight,
    alignItems: "center",
    justifyContent: "center",
  },
  cardTexts: { flex: 1, minWidth: 0 },
  tipHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm2,
    marginBottom: spacing.xs,
  },
  cardTitle: { ...typography.label, color: colors.text },
  cardBody: { ...typography.secondary, color: colors.textBody },
  secondary: { ...typography.caption, color: colors.textSecondary },
  error: { ...typography.caption, color: colors.danger },
  footer: {
    flexDirection: "row",
    gap: spacing.sm2,
    paddingTop: spacing.md,
    paddingHorizontal: spacing.lg3,
    paddingBottom: spacing.lg,
    backgroundColor: colors.white,
    borderTopWidth: borderWidth.thin,
    borderTopColor: colors.border,
  },
  footerSide: { flexShrink: 0 },
  footerMain: { flex: 1 },
});
