import { Button, colors, radius, spacing, typography } from "@app/ui";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { useGoBack } from "../../../navigation/useGoBack";
import { AuthScreen, Checkbox, FieldError, TextAction } from "../../../ui";
import { NeedsNetwork, useIsOnline } from "../../sinconexion";
import { StateScreen } from "../../sistema";
import { type Draft, type DraftStop, type MyPlan, submitPlan } from "../publish/api";
import { useDraftAutosave } from "../publish/autosave";
import { fingerprint } from "../publish/draftCopy";
import { REJECTED, useRefreshMyPlans, useUnsaved } from "../publish/hooks";
import { type Missing, missingFor } from "../publish/missing";
import {
  type DraftTools,
  MissingBar,
  saveErrorKey,
  SaveStatus,
  useSaveErrorText,
  WithDraft,
} from "../publish/parts";
import { problemText } from "../publish/problems";
import { StopEditor } from "../publish/StopEditor";
import { withoutEmptyDays } from "../publish/StopsScreen";
import { type FixPoint, fixPoints, useFixProgress } from "./fixProgress";
import { FixPointRow } from "./parts";
import { photoFixHref } from "./state";
import { WithMyPlan } from "./PlanStatusScreen";

/**
 * «Corregir plan» (boceto CorregirUnico): la nota del revisor, un punto por cosa marcada, que abre
 * su parada o su campo, la casilla y «Enviar a revisión». «Hecho» solo orienta: lo que bloquea el
 * envío es lo que el servidor rechazaría.
 */
export function FixPlanScreen({ planId }: { planId: string }) {
  return (
    <WithMyPlan planId={planId}>
      {({ rejection, ...plan }) =>
        rejection === null ? (
          <NothingToFix />
        ) : (
          <WithDraft planId={planId}>
            {(draft, tools) => (
              <Fix plan={plan} rejection={rejection} draft={draft} tools={tools} />
            )}
          </WithDraft>
        )
      }
    </WithMyPlan>
  );
}

function NothingToFix() {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <StateScreen
      kind="error"
      title={t("planes.mine.fix.nothingTitle")}
      message={t("planes.mine.fix.nothingBody")}
      primary={{
        label: t("planes.publish.toMyPlans"),
        onPress: () => {
          router.dismissTo("/mis-planes");
        },
      }}
    />
  );
}

/** Lo que cambia en el borrador cuando se arregla lo que se abrió en otra pantalla. */
const partOf = (draft: Draft, target: NonNullable<FixPoint["target"]>): string => {
  if (target.kind === "details") return fingerprint(draft.details);
  if (target.kind === "album") {
    return fingerprint(draft.selection.filter((one) => one.stopId === target.stopId));
  }
  return fingerprint([draft.itinerary, draft.selection]);
};

function Fix({
  plan,
  rejection,
  draft,
  tools,
}: {
  plan: Omit<MyPlan, "rejection">;
  rejection: NonNullable<MyPlan["rejection"]>;
  draft: Draft;
  tools: DraftTools;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const goBack = useGoBack(`/mis-planes/${plan.id}`);
  const online = useIsOnline();
  const autosave = useDraftAutosave(plan.id, draft);
  const unsaved = useUnsaved(plan.id);
  const saveErrorText = useSaveErrorText();
  const refreshMyPlans = useRefreshMyPlans();
  const { done, mark, reviewed, forget } = useFixProgress(plan.id, draft.version, rejection.at);
  const [editing, setEditing] = useState<{ stopId: string; key: string | null } | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [sending, setSending] = useState(false);
  // Además del estado: dos toques seguidos llegan antes de que se vuelva a pintar.
  const busy = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  // Lo que solo sabe resolver «Revisar y publicar» (fotos que ya no están en el viaje).
  const [atReview, setAtReview] = useState(false);
  // Mientras viaja el guardado de una parada no se abre nada: se vería como estaba antes y, al
  // guardar encima, se perdería lo recién puesto.
  const [saving, setSaving] = useState(false);
  // Los puntos cuyo guardado no llegó, a la espera de «Reintentar».
  const unsent = useRef(new Set<string>());
  const wasUnsaved = useRef(unsaved);
  // Los puntos abiertos en otra pantalla y cómo estaba lo suyo al abrirlos.
  const opened = useRef(
    new Map<string, { target: NonNullable<FixPoint["target"]>; before: string }>(),
  );

  useEffect(() => {
    const recovered = wasUnsaved.current && !unsaved;
    wasUnsaved.current = unsaved;
    if (!recovered) return;
    setError(null);
    for (const key of unsent.current) mark(key);
    unsent.current.clear();
  }, [unsaved, mark]);

  useEffect(() => {
    // Sin guardar aún no está hecho.
    if (unsaved) return;
    for (const [key, { target, before }] of opened.current) {
      if (partOf(draft, target) === before) continue;
      opened.current.delete(key);
      mark(key);
    }
  }, [draft, unsaved, mark]);

  const points = fixPoints(rejection.reasons, draft, done);
  const doneCount = points.filter((point) => done.has(point.key)).length;
  const lacking = missingFor(4, draft);
  const stops = draft.itinerary.flatMap((day) => day.stops);
  const edited = stops.find((stop) => stop.id === editing?.stopId);

  const open = (point: FixPoint) => {
    const { target } = point;
    if (target === null || saving) return;
    setError(null);
    if (target.kind === "stop") {
      setEditing({ stopId: target.stopId, key: point.key });
      return;
    }
    opened.current.set(point.key, { target, before: partOf(draft, target) });
    if (target.kind === "album") router.push(photoFixHref(plan.id, target.stopId));
    else if (target.kind === "details")
      router.push(`/publicar/${plan.id}/detalles?volver=corregir`);
    else router.push(`/publicar/${plan.id}/paradas`);
  };

  const goTo = (target: Missing["target"]) => {
    if (saving) return;
    if ("stopId" in target) setEditing({ stopId: target.stopId, key: null });
    else if (target.field === "stops") router.push(`/publicar/${plan.id}/paradas`);
    else router.push(`/publicar/${plan.id}/detalles?volver=corregir`);
  };

  /** Guarda el cambio de una parada y, si llega, da por hecho el punto desde el que se abrió. */
  const saveStops = async (change: (stops: DraftStop[]) => DraftStop[]) => {
    const key = editing?.key ?? null;
    setEditing(null);
    setError(null);
    setProblems([]);
    setSaving(true);
    try {
      const result = await tools.save((current) => ({
        itinerary: withoutEmptyDays(
          current.itinerary.map((day) => ({ ...day, stops: change(day.stops) })),
        ),
      }));
      if (!result.ok) {
        setError(saveErrorText(draft, result));
        // Lo que el servidor rechaza no se reintenta.
        if (key !== null && !REJECTED.has(result.status)) unsent.current.add(key);
      } else if (key !== null) mark(key);
    } catch {
      setError(t("planes.publish.errors.save"));
    } finally {
      setSaving(false);
    }
  };

  const send = async () => {
    if (busy.current) return;
    busy.current = true;
    setSending(true);
    setError(null);
    setProblems([]);
    setAtReview(false);
    try {
      const saved = await tools.save({ step: 4 });
      if (!saved.ok) {
        setError(saveErrorText(draft, saved));
        return;
      }
      const result = await submitPlan(plan.id);
      if (result.ok) {
        await forget();
        refreshMyPlans();
        // Ya no hay borrador al que volver.
        if (router.canDismiss()) router.dismissAll();
        router.push(`/publicar/${plan.id}/enviado`);
      } else if (result.code === "PLAN_NOT_SUBMITTABLE") {
        const missing = result.details?.["missing"];
        setProblems(Array.isArray(missing) ? missing.filter((one) => typeof one === "string") : []);
      } else if (result.code === "PLAN_MEDIA_MISSING") {
        setError(
          t("planes.publish.review.mediaMissing", {
            count: (result.details?.["mediaIds"] as unknown[] | undefined)?.length ?? 1,
          }),
        );
        setAtReview(true);
      } else if (result.status === 403 || result.status === 404) {
        setError(t(`planes.publish.errors.${result.status === 403 ? "notOrganizer" : "tripGone"}`));
        setAtReview(true);
      } else {
        setError(t(saveErrorKey(result.status)));
      }
    } catch {
      setError(t("planes.publish.errors.save"));
    } finally {
      // Pase lo que pase se puede volver a intentar.
      busy.current = false;
      setSending(false);
    }
  };

  const subtitleOf = (point: FixPoint): string => {
    if (point.target === null) return t("planes.mine.fix.removed");
    const where =
      point.place === undefined
        ? t(
            point.target.kind === "details"
              ? "planes.mine.fix.details"
              : "planes.mine.fix.stopPhotos",
          )
        : t("planes.mine.fix.place", point.place);
    return point.number === undefined
      ? where
      : `${where}, ${t("planes.mine.fix.photo", { number: point.number })}`;
  };

  return (
    <>
      <AuthScreen
        label={t("planes.mine.fix.label")}
        title={t("planes.mine.fix.title", { title: plan.title })}
        titleSize="largeTitle"
        subtitle={t("planes.mine.fix.subtitle", { count: points.length })}
        onBack={goBack}
        gap={spacing.sm}
        notice={<SaveStatus autosave={autosave} />}
        footer={
          <>
            {error === null ? null : <FieldError message={error} />}
            <MissingBar missing={lacking} onGo={goTo} />
            <Button
              label={t("planes.mine.fix.send")}
              disabled={!online || sending || !confirmed || lacking.length > 0}
              // Con faltas en el borrador ya lo dice la barra de encima.
              {...(confirmed || lacking.length > 0
                ? {}
                : { disabledReason: t("planes.mine.fix.needCheckbox") })}
              onPress={() => void send()}
            />
            <NeedsNetwork />
          </>
        }
      >
        {rejection.note === null ? null : (
          <View style={styles.note}>
            <NativeText style={styles.noteTitle}>{t("planes.mine.fix.note")}</NativeText>
            <NativeText style={styles.noteBody}>{rejection.note}</NativeText>
          </View>
        )}
        <NativeText style={styles.count} accessibilityLiveRegion="polite">
          {t("planes.mine.fix.progress", { done: doneCount, total: points.length })}
        </NativeText>
        {points.map((point) => (
          <FixPointRow
            key={point.key}
            title={t(`planes.mine.fix.points.${point.reason}`)}
            subtitle={subtitleOf(point)}
            done={done.has(point.key)}
            disabled={saving}
            onPress={
              point.target === null
                ? undefined
                : () => {
                    open(point);
                  }
            }
            onReviewed={
              point.review
                ? (value) => {
                    reviewed(point.key, value);
                  }
                : undefined
            }
          />
        ))}
        <Button
          variant="secondary"
          label={t("planes.mine.fix.editStops")}
          disabled={saving}
          onPress={() => {
            router.push(`/publicar/${plan.id}/paradas`);
          }}
        />
        <Checkbox
          panel
          label={t("planes.publish.review.checkbox")}
          checked={confirmed}
          onChange={setConfirmed}
        />
        {problems.length === 0 ? null : (
          <View style={styles.problems} accessibilityLiveRegion="polite">
            <NativeText style={styles.problemsTitle}>
              {t("planes.publish.review.missingTitle")}
            </NativeText>
            {problems.map((code) => (
              <NativeText key={code} style={styles.problem}>
                {problemText(t, draft, code)}
              </NativeText>
            ))}
          </View>
        )}
        {atReview ? (
          <TextAction
            block
            size="label"
            label={t("planes.mine.fix.review")}
            onPress={() => {
              router.push(`/publicar/${plan.id}/revisar`);
            }}
          />
        ) : null}
      </AuthScreen>
      {edited === undefined ? null : (
        <StopEditor
          stop={edited}
          onClose={() => {
            setEditing(null);
          }}
          onSave={(saved) => {
            void saveStops((list) => list.map((stop) => (stop.id === saved.id ? saved : stop)));
          }}
          onRemove={() => {
            void saveStops((list) => list.filter((stop) => stop.id !== edited.id));
          }}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  note: {
    backgroundColor: colors.warningLight,
    borderRadius: radius.chip,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md2,
    gap: spacing.xs,
  },
  noteTitle: { ...typography.labelSmall, color: colors.warning },
  noteBody: { ...typography.bodySmall, color: colors.warning },
  count: { ...typography.labelSmall, color: colors.textSecondary, marginTop: spacing.sm },
  problems: {
    backgroundColor: colors.white,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.xs2,
  },
  problemsTitle: { ...typography.label, color: colors.text },
  problem: { ...typography.bodySmall, color: colors.danger },
});
