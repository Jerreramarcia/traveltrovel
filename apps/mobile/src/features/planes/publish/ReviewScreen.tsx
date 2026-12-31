import {
  Button,
  colors,
  DiscardDialog,
  Icon,
  type IconName,
  iconSize,
  radius,
  spacing,
  typography,
} from "@app/ui";
import { type Href, useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { useGoBack } from "../../../navigation/useGoBack";
import { AuthScreen, Checkbox, FieldError, TextAction } from "../../../ui";
import { useUploads } from "../../medios";
import { NeedsNetwork, useIsOnline } from "../../sinconexion";
import { type Draft, submitPlan } from "./api";
import { useRefreshMyPlans } from "./hooks";
import { type Missing, missingFor } from "./missing";
import {
  type DraftTools,
  MissingBar,
  saveErrorKey,
  StepProgress,
  useSaveErrorText,
  WithDraft,
} from "./parts";
import { PreviewStep } from "./PreviewStep";
import { type Problem, problemsOf, problemText } from "./problems";
import { answerableStops, unanswered, unconfirmedSecrets, uploadStopOf } from "./unanswered";
import { usePlanTrip } from "./usePlanTrip";

/**
 * «Publicar 4» (boceto Publicar4Previa): la vista previa, los avisos (con el recordatorio de
 * «Plan probado» si se ha pedido en el paso 2) y la casilla. «Enviar a revisión» lo manda a
 * revisar. El precio de pago y los enlaces de reserva son de otras fases.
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
  const priced = stops.every((stop) => stop.priceLevel !== null);

  // El viaje del plan: de él salen las fotos de la vista previa y lo que aún se está subiendo.
  const { trip, stops: tripMedia, state, retry } = usePlanTrip(draft.planId);
  const uploads = useUploads({ planId: draft.planId }).items;
  // Con fotos del viaje o subidas de por medio, sin él no se sabe qué falta ni qué es cada cosa.
  const fromTrip = draft.selection.some((item) => item.source.kind === "trip");
  const unknownTrip = state !== "ready" && (fromTrip || uploads.length > 0);
  // Solo cuenta lo que se puede resolver en alguna parada: lo demás no bloquea el envío.
  const answerable = answerableStops(draft, trip);
  const unsent = uploads.filter(
    (entry) => entry.status !== "done" && answerable.has(uploadStopOf(entry) ?? ""),
  );
  const media = {
    uploading: unsent.filter((entry) => entry.status !== "failed"),
    failed: unsent.filter((entry) => entry.status === "failed"),
    unanswered: unanswered(draft, trip, uploads),
  };
  // Lo de «Solo tú» elegido sin preguntar (borradores de antes de la 6c): se confirma o se quita.
  const secrets = unconfirmedSecrets(draft, tripMedia);
  const [askingSecret, setAskingSecret] = useState(false);
  const lacking = missingFor(4, draft, {
    uploading: media.uploading.length,
    failed: media.failed.length,
    unanswered: media.unanswered.length,
    secret: secrets.length,
  });
  const settleSecrets = async (publish: boolean) => {
    setAskingSecret(false);
    const ids = new Set(secrets.map((item) => item.source.mediaId));
    const isSecret = (item: Draft["selection"][number]) =>
      item.source.kind === "trip" && ids.has(item.source.mediaId);
    const result = await tools.save((current) => ({
      selection: publish
        ? current.selection.map((item) =>
            isSecret(item) ? { ...item, privateConfirmed: true } : item,
          )
        : current.selection.filter((item) => !isSecret(item)),
    }));
    if (!result.ok) setError(saveErrorText(draft, result));
  };

  const goTo = (target: Missing["target"]) => {
    const base = `/publicar/${draft.planId}` as const;
    if ("field" in target && target.field === "secret") {
      setAskingSecret(true);
    } else if ("stopId" in target || target.field === "stops") {
      router.dismissTo(`${base}/paradas`);
    } else if (
      target.field === "uploading" ||
      target.field === "failed" ||
      target.field === "unanswered"
    ) {
      const [first] = media[target.field];
      const stopId = first === undefined ? undefined : answerable.get(uploadStopOf(first) ?? "");
      if (stopId !== undefined) router.push(`${base}/fotos/${stopId}`);
    } else {
      router.dismissTo(`${base}/detalles?faltan=${target.field}`);
    }
  };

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

  const codesOf = (step: Problem["step"]) =>
    problems.filter((one) => one.step === step).map((one) => one.code);

  // Con faltas o con el fallo ya lo dicen las líneas de encima del botón.
  const reason = unknownTrip
    ? state === "loading"
      ? t("planes.publish.review.tripLoading")
      : null
    : confirmed || lacking.length > 0
      ? null
      : t("planes.publish.review.needCheckbox");

  return (
    <>
      <AuthScreen
        label={t("planes.publish.review.step")}
        title={t("planes.publish.review.title")}
        titleSize="title"
        onBack={goBack}
        gap={spacing.sm}
        notice={<StepProgress step={4} />}
        footer={
          <>
            {unknownTrip && state === "failed" ? (
              <>
                <FieldError message={t("planes.publish.review.tripFailed")} />
                <TextAction block size="label" label={t("state.retry")} onPress={retry} />
              </>
            ) : null}
            <MissingBar missing={lacking} onGo={goTo} />
            <Button
              label={t("planes.publish.review.submit")}
              disabled={!online || sending || unknownTrip || !confirmed || lacking.length > 0}
              disabledReason={reason ?? undefined}
              onPress={() => void send()}
            />
            <NeedsNetwork />
          </>
        }
      >
        {fromTrip && state !== "ready" ? (
          state === "loading" ? (
            <NativeText style={styles.noticeText}>
              {t("planes.publish.review.tripLoading")}
            </NativeText>
          ) : null
        ) : (
          <>
            {/* Borrado, o ya no lo organizo: la vista previa no las puede enseñar y se dice. */}
            {fromTrip && trip === null ? (
              <Notice icon="alert-triangle" alert text={t("planes.publish.review.tripMediaGone")} />
            ) : null}
            <PreviewStep draft={draft} trip={trip} stops={tripMedia} />
          </>
        )}
        <Notice
          icon="check"
          text={t(
            priced ? "planes.publish.review.summaryPriced" : "planes.publish.review.summary",
            {
              stops: t("planes.plan.stops", { count: stops.length }),
              days: t("planes.plan.days", { count: draft.itinerary.length }),
            },
          )}
        />
        {draft.selection.length === 0 ? null : (
          <Notice icon="check" text={t("planes.publish.review.peopleChecked")} />
        )}
        {draft.badgeRequested === true ? (
          <Notice icon="shield" text={t("planes.publish.review.badgeRequested")} />
        ) : null}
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
                {problemText(t, draft, problem.code)}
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
      <DiscardDialog
        visible={askingSecret}
        title={t("planes.publish.media.secretTitle")}
        message={t("planes.publish.media.secretBody")}
        keepLabel={t("planes.publish.media.secretKeep")}
        discardLabel={t("planes.publish.media.secretConfirm")}
        onKeep={() => void settleSecrets(false)}
        onDiscard={() => void settleSecrets(true)}
      />
    </>
  );
}

function Notice({ icon, text, alert = false }: { icon: IconName; text: string; alert?: boolean }) {
  return (
    <View style={styles.notice}>
      <View style={[styles.noticeMark, alert && styles.noticeAlert]}>
        <Icon name={icon} size={iconSize.action} color={alert ? colors.warning : colors.accent} />
      </View>
      <NativeText style={styles.noticeText}>{text}</NativeText>
    </View>
  );
}

const MARK = 24;

const styles = StyleSheet.create({
  notice: { flexDirection: "row", alignItems: "center", gap: spacing.sm2 },
  noticeMark: {
    width: MARK,
    height: MARK,
    borderRadius: MARK / 2,
    backgroundColor: colors.accentLight,
    alignItems: "center",
    justifyContent: "center",
  },
  noticeAlert: { backgroundColor: colors.warningLight },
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
