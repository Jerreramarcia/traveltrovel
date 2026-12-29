import {
  Button,
  colors,
  coverGradientFor,
  coverGradientPoints,
  coverScrim,
  Icon,
  type IconName,
  iconSize,
  layout,
  radius,
  spacing,
  typography,
} from "@app/ui";
import { LinearGradient } from "expo-linear-gradient";
import { type Href, useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { useGoBack } from "../../../navigation/useGoBack";
import { AuthScreen, Checkbox, FieldError, TextAction } from "../../../ui";
import { NeedsNetwork, useIsOnline } from "../../sinconexion";
import { type Draft, submitPlan } from "./api";
import { useRefreshMyPlans } from "./hooks";
import { type DraftTools, saveErrorKey, StepProgress, useSaveErrorText, WithDraft } from "./parts";
import { describeProblem, type Problem, problemsOf } from "./problems";

/**
 * «Publicar 4» (boceto Publicar4): la vista previa, los avisos y la casilla. «Publicar plan» lo
 * manda a revisión. El precio de pago, «Plan probado» y los enlaces de reserva son de otras fases.
 */
export function ReviewScreen({ planId }: { planId: string }) {
  return (
    <WithDraft planId={planId}>
      {(draft, tools) => <Review draft={draft} tools={tools} />}
    </WithDraft>
  );
}

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((one): one is string => typeof one === "string") : [];

function Review({ draft, tools }: { draft: Draft; tools: DraftTools }) {
  const { t } = useTranslation();
  const router = useRouter();
  const goBack = useGoBack(`/publicar/${draft.planId}/paradas`);
  const online = useIsOnline();
  const refreshMyPlans = useRefreshMyPlans();
  const [confirmed, setConfirmed] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [problems, setProblems] = useState<Problem[]>([]);
  const [lost, setLost] = useState<string[]>([]);
  // Sin el viaje (borrado, o ya no lo organizo) no se publican sus fotos nuevas: las del plan, sí.
  const [tripLost, setTripLost] = useState<{
    reason: "notOrganizer" | "tripGone";
    mediaIds: string[];
  } | null>(null);
  const saveErrorText = useSaveErrorText();

  const stops = draft.itinerary.flatMap((day) => day.stops);
  const withoutTip = stops.filter((stop) => stop.tip === null).length;

  const clear = () => {
    setError(null);
    setProblems([]);
    setLost([]);
    setTripLost(null);
  };

  // Sale del asistente: sus pasos no quedan debajo en la pila.
  const leaveTo = (href: Href) => {
    if (router.canDismiss()) router.dismissAll();
    router.push(href);
  };

  const keep = async () => {
    clear();
    setSending(true);
    const result = await tools.save({ step: 4 });
    setSending(false);
    if (result.ok) leaveTo("/mis-planes");
    else setError(saveErrorText(draft, result));
  };

  // `without`: fotos que ya no están en el viaje y se quitan de lo elegido antes de enviar.
  const send = async (without: string[] = []) => {
    clear();
    setSending(true);
    const gone = new Set(without);
    const selection = (tools.cached() ?? draft).selection.filter(
      (item) => !gone.has(item.source.mediaId),
    );
    const saved = await tools.save({ step: 4, selection });
    if (!saved.ok) {
      setSending(false);
      setError(saveErrorText(draft, saved));
      return;
    }
    const result = await submitPlan(draft.planId);
    setSending(false);
    if (result.ok) {
      refreshMyPlans();
      // Ya no hay borrador al que volver.
      leaveTo(`/publicar/${draft.planId}/enviado`);
      return;
    }
    if (result.code === "PLAN_NOT_SUBMITTABLE") {
      setProblems(problemsOf(strings(result.details?.["missing"])));
    } else if (result.code === "PLAN_MEDIA_MISSING") {
      setLost(strings(result.details?.["mediaIds"]));
    } else if (result.status === 403 || result.status === 404) {
      // Solo pasa con fotos o vídeos nuevos del viaje: se pueden quitar y enviar con los del plan.
      setTripLost({
        reason: result.status === 403 ? "notOrganizer" : "tripGone",
        mediaIds: selection
          .filter((item) => item.source.kind === "trip")
          .map((item) => item.source.mediaId),
      });
    } else {
      setError(t(saveErrorKey(result.status)));
    }
  };

  const textOf = (code: string) => {
    const problem = describeProblem(draft, code);
    if (problem.kind === "day") return t("planes.publish.review.emptyDay", { day: problem.day });
    if (problem.kind === "stop") {
      return `${problem.name}: ${t(`planes.publish.review.stopField.${problem.field as "name" | "time" | "coordinates" | "priceLevel"}`)}`;
    }
    return t(
      `planes.publish.review.field.${problem.field as "title" | "summary" | "categories" | "tips" | "stops" | "confirmed"}`,
    );
  };
  const codesOf = (step: Problem["step"]) =>
    problems.filter((one) => one.step === step).map((one) => one.code);

  return (
    <AuthScreen
      label={t("planes.publish.review.step")}
      title={t("planes.publish.review.title")}
      titleSize="largeTitle"
      subtitle={t("planes.publish.review.subtitle")}
      onBack={goBack}
      gap={spacing.sm}
      notice={<StepProgress step={4} />}
      footer={
        <>
          <Button
            label={t("planes.publish.review.submit")}
            disabled={!online || sending || !confirmed}
            onPress={() => void send()}
          />
          <NeedsNetwork />
        </>
      }
    >
      <View style={styles.preview}>
        <LinearGradient
          colors={coverGradientFor(draft.planId)}
          start={coverGradientPoints.start}
          end={coverGradientPoints.end}
          style={StyleSheet.absoluteFill}
        />
        <LinearGradient colors={coverScrim} style={styles.scrim}>
          <View style={styles.previewTexts}>
            <NativeText style={styles.previewTitle}>{draft.details.title}</NativeText>
            <NativeText style={styles.previewBy}>{t("planes.publish.review.you")}</NativeText>
          </View>
          <NativeText style={styles.price}>{t("planes.plan.prices.gratis")}</NativeText>
        </LinearGradient>
      </View>
      <Notice
        icon="check"
        text={t("planes.publish.review.summary", {
          stops: t("planes.plan.stops", { count: stops.length }),
          days: t("planes.plan.days", { count: draft.itinerary.length }),
        })}
      />
      <Notice icon="check" text={t("planes.publish.review.free")} />
      {withoutTip === 0 ? null : (
        <Notice
          icon="alert-triangle"
          alert
          text={t("planes.publish.review.withoutTip", { count: withoutTip })}
        />
      )}
      <Checkbox
        panel
        label={t("planes.publish.review.checkbox")}
        checked={confirmed}
        onChange={setConfirmed}
      />
      <TextAction
        block
        size="label"
        label={t("planes.publish.review.rules")}
        onPress={() => {
          router.push("/mis-planes/normas");
        }}
      />
      {problems.length === 0 ? null : (
        <View style={styles.problems} accessibilityLiveRegion="polite">
          <NativeText style={styles.problemsTitle}>
            {t("planes.publish.review.missingTitle")}
          </NativeText>
          {problems.map((problem) => (
            <NativeText key={problem.code} style={styles.problem}>
              {textOf(problem.code)}
            </NativeText>
          ))}
          {codesOf(2).length === 0 ? null : (
            <TextAction
              block
              size="label"
              label={t("planes.publish.review.fixDetails")}
              onPress={() => {
                router.dismissTo(
                  `/publicar/${draft.planId}/detalles?faltan=${codesOf(2).join(",")}`,
                );
              }}
            />
          )}
          {codesOf(3).length === 0 ? null : (
            <TextAction
              block
              size="label"
              label={t("planes.publish.review.fixStops")}
              onPress={() => {
                router.dismissTo(`/publicar/${draft.planId}/paradas`);
              }}
            />
          )}
        </View>
      )}
      {lost.length === 0 ? null : (
        <View style={styles.problems} accessibilityLiveRegion="polite">
          <NativeText style={styles.problem}>
            {t("planes.publish.review.mediaMissing", { count: lost.length })}
          </NativeText>
          <TextAction
            block
            size="label"
            label={t("planes.publish.review.dropMedia")}
            onPress={() => void send(lost)}
          />
        </View>
      )}
      {tripLost === null ? null : (
        <View style={styles.problems} accessibilityLiveRegion="polite">
          <NativeText style={styles.problem}>
            {t(`planes.publish.errors.${tripLost.reason}`)}
          </NativeText>
          {tripLost.mediaIds.length === 0 ? null : (
            <TextAction
              block
              size="label"
              label={t("planes.publish.review.dropTripMedia")}
              onPress={() => void send(tripLost.mediaIds)}
            />
          )}
        </View>
      )}
      {error === null ? null : <FieldError message={error} />}
      <TextAction
        block
        size="label"
        tone="muted"
        label={t("planes.publish.review.keepDraft")}
        disabled={!online || sending}
        onPress={() => void keep()}
      />
    </AuthScreen>
  );
}

function Notice({ icon, text, alert = false }: { icon: IconName; text: string; alert?: boolean }) {
  return (
    <View style={styles.notice}>
      <View style={[styles.noticeMark, alert && styles.noticeAlert]}>
        <Icon name={icon} size={iconSize.action} color={alert ? colors.danger : colors.accent} />
      </View>
      <NativeText style={styles.noticeText}>{text}</NativeText>
    </View>
  );
}

const MARK = 24;

const styles = StyleSheet.create({
  preview: {
    minHeight: layout.tripCard,
    borderRadius: radius.chip,
    overflow: "hidden",
    justifyContent: "flex-end",
    marginBottom: spacing.xs2,
  },
  scrim: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: spacing.md,
    paddingHorizontal: spacing.md2,
    paddingTop: spacing.xl,
    paddingBottom: spacing.md,
  },
  previewTexts: { flex: 1 },
  previewTitle: { ...typography.heading, color: colors.white },
  previewBy: { ...typography.captionSmall, color: colors.white },
  price: {
    ...typography.label,
    color: colors.text,
    backgroundColor: colors.white,
    borderRadius: radius.sm,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm2,
    overflow: "hidden",
  },
  notice: { flexDirection: "row", alignItems: "center", gap: spacing.sm2 },
  noticeMark: {
    width: MARK,
    height: MARK,
    borderRadius: MARK / 2,
    backgroundColor: colors.accentLight,
    alignItems: "center",
    justifyContent: "center",
  },
  noticeAlert: { backgroundColor: colors.dangerLight },
  noticeText: { ...typography.secondary, color: colors.text, flex: 1 },
  problems: {
    backgroundColor: colors.white,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.xs2,
  },
  problemsTitle: { ...typography.label, color: colors.text },
  problem: { ...typography.bodySmall, color: colors.danger },
});
