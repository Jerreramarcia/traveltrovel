import {
  borderWidth,
  Button,
  colors,
  controlHeight,
  coverGradientFor,
  coverGradientPoints,
  coverScrim,
  Icon,
  iconSize,
  layout,
  radius,
  spacing,
  typography,
} from "@app/ui";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { useGoBack } from "../../../navigation/useGoBack";
import { AuthScreen, FieldError, TextAction } from "../../../ui";
import { NeedsNetwork, useIsOnline } from "../../sinconexion";
import { StateScreen } from "../../sistema";
import { formatDateRange, isOrganizer, type TripSummary, useTrips } from "../../viajes";
import { createPlan, type MyPlan, startNewVersion } from "./api";
import { isLocked, useMyPlans, useStoreDraft } from "./hooks";
import { StepProgress } from "./parts";
import { stepHref } from "./steps";

// Lo que el plan toma del viaje: información, no casillas.
const USED = [
  ["media", "image"],
  ["places", "map-pin"],
  ["expenses", "wallet"],
] as const;

/**
 * «Publicar 1» (boceto Publicar): los viajes que organizo y tienen paradas; uno que ya dio un plan
 * se edita. El aviso de datos fiscales y las reservas de la Cartera son de otras fases.
 */
export function ChooseTripScreen({
  tripId,
}: {
  /** El viaje desde el que se llega: aparece ya elegido. */
  tripId?: string | undefined;
}) {
  const { t } = useTranslation();
  const online = useIsOnline();
  const trips = useTrips();
  const plans = useMyPlans();
  if (trips.data !== undefined && plans.data !== undefined) {
    const eligible = trips.data.filter((trip) => isOrganizer(trip) && trip.stopCount > 0);
    return <Choose trips={eligible} plans={plans.data} initial={tripId} />;
  }
  const retry = {
    label: t("state.retry"),
    onPress: () => {
      void trips.refetch();
      void plans.refetch();
    },
  };
  if (!online) return <StateScreen kind="offline" primary={retry} />;
  if (trips.isError || plans.isError) return <StateScreen kind="error" primary={retry} />;
  return <StateScreen kind="loading" />;
}

function Choose({
  trips,
  plans,
  initial,
}: {
  trips: TripSummary[];
  plans: MyPlan[];
  initial: string | undefined;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const goBack = useGoBack("/perfil");
  const online = useIsOnline();
  const store = useStoreDraft();
  const refetchPlans = useMyPlans().refetch;
  const [picked, setPicked] = useState<string | null>(initial ?? null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const planOf = (tripId: string) => plans.find((plan) => plan.sourceTripId === tripId);
  const open = trips.filter((trip) => {
    const plan = planOf(trip.id);
    return plan === undefined || !isLocked(plan);
  });
  // Llegando desde un viaje no se elige otro por su cuenta.
  const chosen =
    open.find((trip) => trip.id === picked) ?? (initial === undefined ? open[0] : undefined);
  const asked = trips.find((trip) => trip.id === initial);
  const askedPlan = asked === undefined ? undefined : planOf(asked.id);
  const inReview =
    asked !== undefined && askedPlan !== undefined && isLocked(askedPlan) && chosen === undefined
      ? { name: asked.name, planId: askedPlan.id }
      : null;
  const chosenPlan = chosen === undefined ? undefined : planOf(chosen.id);

  const fail = () => {
    setError(t("planes.publish.errors.save"));
  };

  const go = async () => {
    if (chosen === undefined) return;
    setError(null);
    if (chosenPlan !== undefined && chosenPlan.draftStep !== null) {
      router.push(stepHref(chosenPlan.id, chosenPlan.draftStep));
      return;
    }
    setSending(true);
    const result =
      chosenPlan === undefined ? await createPlan(chosen.id) : await startNewVersion(chosenPlan.id);
    setSending(false);
    if (result.ok) {
      store(result.data);
      router.push(stepHref(result.data.planId, result.data.step));
      return;
    }
    if (result.code === "PLAN_ALREADY_EXISTS") {
      const existing = result.details?.["planId"];
      void refetchPlans();
      if (typeof existing === "string") router.push(stepHref(existing, 2));
      else setError(t("planes.publish.trip.takenByOther"));
      return;
    }
    fail();
  };

  return (
    <AuthScreen
      label={t("planes.publish.trip.step")}
      title={t("planes.publish.trip.title")}
      titleSize="largeTitle"
      subtitle={t("planes.publish.trip.subtitle")}
      onBack={goBack}
      gap={spacing.sm2}
      notice={<StepProgress step={1} />}
      footer={
        <>
          <Button
            label={
              chosenPlan === undefined
                ? t("planes.publish.continue")
                : t("planes.publish.trip.edit")
            }
            disabled={!online || sending || chosen === undefined}
            // Sin red lo dice la línea de debajo.
            {...(online && chosen === undefined
              ? { disabledReason: t("planes.publish.trip.chooseOne") }
              : {})}
            onPress={() => void go()}
          />
          <NeedsNetwork />
        </>
      }
    >
      {inReview === null ? null : (
        <View accessibilityLiveRegion="polite">
          <NativeText style={styles.empty}>
            {t("planes.publish.trip.inReview", { name: inReview.name })}
          </NativeText>
          <TextAction
            block
            size="label"
            label={t("planes.publish.trip.seePlan")}
            onPress={() => {
              router.push(`/mis-planes/${inReview.planId}`);
            }}
          />
        </View>
      )}
      {trips.length === 0 ? (
        <NativeText style={styles.empty}>{t("planes.publish.trip.empty")}</NativeText>
      ) : null}
      <View accessibilityRole="radiogroup" style={styles.list}>
        {trips.map((trip) => {
          const plan = planOf(trip.id);
          const locked = plan !== undefined && isLocked(plan);
          const badge =
            plan === undefined
              ? null
              : locked
                ? t("planes.publish.status.in_review")
                : t("planes.publish.trip.edit");
          return (
            <TripCover
              key={trip.id}
              trip={trip}
              badge={badge}
              checked={chosen?.id === trip.id}
              disabled={locked}
              onPress={() => {
                setError(null);
                setPicked(trip.id);
              }}
            />
          );
        })}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${t("planes.publish.trip.oldTripTitle")} ${t("planes.publish.trip.oldTripBody")}`}
        onPress={() => {
          router.push("/viajes/nuevo");
        }}
        style={styles.oldTrip}
      >
        <View style={styles.oldTripTexts}>
          <NativeText style={styles.oldTripTitle}>
            {t("planes.publish.trip.oldTripTitle")}
          </NativeText>
          <NativeText style={styles.oldTripBody}>{t("planes.publish.trip.oldTripBody")}</NativeText>
        </View>
        <NativeText style={styles.oldTripAction}>{t("planes.publish.trip.addTrip")}</NativeText>
      </Pressable>
      <NativeText accessibilityRole="header" style={styles.section}>
        {t("planes.publish.trip.whatWeUse")}
      </NativeText>
      <View style={styles.used}>
        {USED.map(([key, icon]) => (
          <View key={key} style={styles.usedRow}>
            <Icon name={icon} size={iconSize.row} color={colors.accent} />
            <NativeText style={styles.usedText}>{t(`planes.publish.trip.used.${key}`)}</NativeText>
          </View>
        ))}
      </View>
      <NativeText style={styles.privacy}>{t("planes.publish.trip.privacy")}</NativeText>
      {error === null ? null : <FieldError message={error} />}
    </AuthScreen>
  );
}

function TripCover({
  trip,
  badge,
  checked,
  disabled,
  onPress,
}: {
  trip: TripSummary;
  badge: string | null;
  checked: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const meta = `${formatDateRange(trip.startDate, trip.endDate)} · ${t("planes.plan.stops", { count: trip.stopCount })}`;
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={[trip.name, meta, badge].filter((part) => part !== null).join(", ")}
      accessibilityState={{ checked, selected: checked, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.cover, checked && styles.coverChecked]}
    >
      <LinearGradient
        colors={coverGradientFor(trip.id)}
        start={coverGradientPoints.start}
        end={coverGradientPoints.end}
        style={StyleSheet.absoluteFill}
      />
      <View style={[styles.mark, checked && styles.markChecked]}>
        {checked ? <Icon name="check" size={iconSize.action} color={colors.white} /> : null}
      </View>
      {badge === null ? null : <NativeText style={styles.badge}>{badge}</NativeText>}
      <LinearGradient colors={coverScrim} style={styles.scrim}>
        <NativeText style={styles.coverName}>{trip.name}</NativeText>
        <NativeText style={styles.coverMeta}>{meta}</NativeText>
      </LinearGradient>
    </Pressable>
  );
}

// La marca redonda de la tarjeta elegida (28 en el boceto).
const MARK = 28;

const styles = StyleSheet.create({
  empty: { ...typography.secondary, color: colors.textBody },
  list: { gap: spacing.sm2 },
  cover: {
    minHeight: layout.tripHero,
    borderRadius: radius.sm + spacing.xs,
    overflow: "hidden",
    borderWidth: borderWidth.tile,
    borderColor: "transparent",
    justifyContent: "flex-end",
  },
  coverChecked: { borderColor: colors.accent },
  mark: {
    position: "absolute",
    top: spacing.sm2,
    right: spacing.sm2,
    width: MARK,
    height: MARK,
    borderRadius: MARK / 2,
    borderWidth: borderWidth.mark,
    borderColor: colors.white,
    alignItems: "center",
    justifyContent: "center",
  },
  markChecked: { backgroundColor: colors.accent },
  badge: {
    ...typography.captionStrong,
    position: "absolute",
    top: spacing.sm2,
    left: spacing.sm2,
    backgroundColor: colors.white,
    color: colors.text,
    borderRadius: radius.chip,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm2,
    overflow: "hidden",
  },
  scrim: { paddingHorizontal: spacing.md, paddingTop: spacing.xl, paddingBottom: spacing.sm },
  coverName: { ...typography.headline, color: colors.white },
  coverMeta: { ...typography.captionSmall, color: colors.white },
  oldTrip: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.accentLight,
    borderRadius: radius.sm,
    paddingVertical: spacing.sm2,
    paddingHorizontal: spacing.md,
  },
  oldTripTexts: { flex: 1 },
  oldTripTitle: { ...typography.labelSmall, color: colors.text },
  oldTripBody: { ...typography.caption, color: colors.text },
  oldTripAction: { ...typography.labelSmall, color: colors.accent },
  section: { ...typography.labelSmall, color: colors.textSecondary, marginTop: spacing.xs },
  used: { gap: spacing.sm },
  usedRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: controlHeight.tall,
    paddingHorizontal: spacing.md2,
    borderRadius: radius.sm,
    backgroundColor: colors.white,
  },
  usedText: { ...typography.secondary, color: colors.text },
  privacy: { ...typography.captionSmall, color: colors.textSecondary },
});
