import {
  Button,
  CircleIconButton,
  colors,
  Icon,
  iconSize,
  radius,
  spacing,
  typography,
} from "@app/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { useGoBack } from "../../../navigation/useGoBack";
import { AuthScreen, Checkbox, FieldError, TextAction, TextField } from "../../../ui";
import { NeedsNetwork, useIsOnline } from "../../sinconexion";
import { CATEGORIES } from "../categories";
import { FilterChip } from "../parts";
import type { Draft, DraftDetails } from "./api";
import { useDraftBudget, useSaveOnLeave } from "./hooks";
import { type DraftTools, saveErrorKey, StepProgress, WithDraft } from "./parts";

const MAX_TIPS = 8;
const MIN_TIPS = 3;
const PACES = ["tranquilo", "medio", "intenso"] as const;

/** Lo que se guarda: sin los consejos vacíos. */
const cleaned = (details: DraftDetails): DraftDetails => ({
  ...details,
  tips: details.tips.map((tip) => tip.trim()).filter((tip) => tip !== ""),
});

/**
 * «Publicar 2» (boceto Publicar2Gratis, con el aviso de Publicar2): los textos del plan. El precio
 * es «Gratis»; los de pago y «Plan probado» son de otras fases. `missing` son los campos que al
 * enviar faltaban (`summary,tips`…).
 */
export function DetailsScreen({
  planId,
  missing,
}: {
  planId: string;
  missing?: string | undefined;
}) {
  return (
    <WithDraft planId={planId}>
      {(draft, tools) => <Details draft={draft} tools={tools} missing={missing} />}
    </WithDraft>
  );
}

function Details({
  draft,
  tools,
  missing,
}: {
  draft: Draft;
  tools: DraftTools;
  missing: string | undefined;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const goBack = useGoBack("/publicar");
  const online = useIsOnline();
  const budget = useDraftBudget(draft.planId);
  const [details, setDetails] = useState(draft.details);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useSaveOnLeave(() => {
    const next = cleaned(details);
    return JSON.stringify(next) === JSON.stringify(tools.cached()?.details)
      ? null
      : { details: next };
  }, tools.save);

  const set = (patch: Partial<DraftDetails>) => {
    setDetails((current) => ({ ...current, ...patch }));
  };
  const flagged = new Set((missing ?? "").split(","));
  const errorFor = (field: "title" | "summary" | "categories" | "tips") =>
    flagged.has(field) ? t(`planes.publish.details.missing.${field}`) : undefined;

  const next = async () => {
    setSending(true);
    setError(null);
    const result = await tools.save({ step: 3, details: cleaned(details) });
    setSending(false);
    if (result.ok) router.push(`/publicar/${draft.planId}/paradas`);
    else setError(t(saveErrorKey(result.status)));
  };

  const stops = draft.itinerary.reduce((sum, day) => sum + day.stops.length, 0);
  const summaryLine = [
    t("planes.publish.details.draftStops", {
      stops: t("planes.plan.stops", { count: stops }),
      days: t("planes.plan.days", { count: draft.itinerary.length }),
    }),
    t("planes.publish.details.realTimes"),
    ...(typeof budget.data === "number" ? [t("planes.publish.details.tripExpenses")] : []),
  ].join(" · ");
  const shownBudget = details.budgetPerDayEur ?? budget.data ?? null;

  return (
    <AuthScreen
      label={t("planes.publish.details.step")}
      title={t("planes.publish.details.title")}
      titleSize="largeTitle"
      subtitle={t("planes.publish.details.subtitle")}
      onBack={goBack}
      gap={spacing.md}
      notice={<StepProgress step={2} />}
      footer={
        <>
          {error === null ? null : <FieldError message={error} />}
          <Button
            label={t("planes.publish.continue")}
            disabled={!online || sending}
            onPress={() => void next()}
          />
          <NeedsNetwork />
        </>
      }
    >
      <View style={styles.card}>
        <View style={styles.cardHead}>
          <View style={styles.tick}>
            <Icon name="check" size={iconSize.action} color={colors.accent} />
          </View>
          <NativeText style={styles.cardTitle}>{t("planes.publish.details.ready")}</NativeText>
        </View>
        <NativeText style={styles.cardBody}>{summaryLine}</NativeText>
      </View>
      <TextField
        label={t("planes.publish.details.name")}
        value={details.title}
        maxLength={90}
        onChangeText={(title) => {
          set({ title });
        }}
        error={errorFor("title")}
      />
      <View style={styles.group}>
        <NativeText style={styles.label}>{t("planes.publish.details.price")}</NativeText>
        <View style={styles.price}>
          <NativeText style={styles.priceText}>{t("planes.plan.prices.gratis")}</NativeText>
        </View>
        <NativeText style={styles.note}>
          <NativeText style={styles.noteStrong}>{t("planes.publish.details.freeTitle")}</NativeText>{" "}
          {t("planes.publish.details.freeBody")}
        </NativeText>
      </View>
      <View style={styles.group}>
        <Checkbox
          panel
          label={t("planes.publish.details.showBudget")}
          checked={details.budgetPerDayEur !== null}
          disabled={shownBudget === null}
          onChange={(checked) => {
            set({ budgetPerDayEur: checked ? shownBudget : null });
          }}
        />
        {budget.data === null && details.budgetPerDayEur === null ? (
          <NativeText style={styles.help}>{t("planes.publish.details.noExpenses")}</NativeText>
        ) : null}
        {details.budgetPerDayEur === null ? null : (
          <NativeText style={styles.help}>
            {t("planes.publish.details.budgetValue", { amount: details.budgetPerDayEur })}
          </NativeText>
        )}
      </View>
      <TextField
        label={t("planes.publish.details.summary")}
        value={details.summary}
        maxLength={600}
        multiline
        hint={t("planes.publish.details.summaryHelp")}
        onChangeText={(summary) => {
          set({ summary });
        }}
        error={errorFor("summary")}
      />
      <TextField
        label={t("planes.plan.forWhom")}
        value={details.forWhom}
        maxLength={300}
        multiline
        onChangeText={(forWhom) => {
          set({ forWhom });
        }}
      />
      <View style={styles.group}>
        <NativeText style={styles.label}>{t("planes.publish.details.categories")}</NativeText>
        <View style={styles.chips}>
          {CATEGORIES.map((category) => {
            const selected = details.categories.includes(category);
            return (
              <FilterChip
                key={category}
                label={t(`planes.categories.${category}`)}
                selected={selected}
                onPress={() => {
                  set({
                    categories: selected
                      ? details.categories.filter((one) => one !== category)
                      : [...details.categories, category],
                  });
                }}
              />
            );
          })}
        </View>
        {flagged.has("categories") ? (
          <FieldError message={t("planes.publish.details.missing.categories")} />
        ) : null}
      </View>
      <View style={styles.group}>
        <NativeText style={styles.label}>{t("planes.publish.details.pace")}</NativeText>
        <View accessibilityRole="radiogroup" style={styles.chips}>
          {PACES.map((pace) => (
            <FilterChip
              key={pace}
              radio
              label={t(`planes.plan.paces.${pace}`)}
              selected={details.pace === pace}
              onPress={() => {
                set({ pace });
              }}
            />
          ))}
        </View>
      </View>
      <TextField
        label={t("planes.plan.bestTime")}
        value={details.bestTime}
        maxLength={300}
        onChangeText={(bestTime) => {
          set({ bestTime });
        }}
      />
      <View style={styles.group}>
        <NativeText style={styles.label}>{t("planes.publish.details.tips")}</NativeText>
        <NativeText style={styles.help}>
          {t("planes.publish.details.tipsHelp", { min: MIN_TIPS, max: MAX_TIPS })}
        </NativeText>
        {details.tips.map((tip, index) => (
          <View key={index} style={styles.tipRow}>
            <View style={styles.tipField}>
              <TextField
                label={t("planes.publish.details.tip", { number: index + 1 })}
                value={tip}
                maxLength={300}
                multiline
                onChangeText={(text) => {
                  set({ tips: details.tips.map((one, at) => (at === index ? text : one)) });
                }}
              />
            </View>
            <CircleIconButton
              icon="close"
              accessibilityLabel={t("planes.publish.details.removeTip", { number: index + 1 })}
              onPress={() => {
                set({ tips: details.tips.filter((_, at) => at !== index) });
              }}
            />
          </View>
        ))}
        {details.tips.length < MAX_TIPS ? (
          <TextAction
            block
            size="label"
            label={t("planes.publish.details.addTip")}
            onPress={() => {
              set({ tips: [...details.tips, ""] });
            }}
          />
        ) : null}
        {flagged.has("tips") ? (
          <FieldError message={t("planes.publish.details.missing.tips")} />
        ) : null}
      </View>
    </AuthScreen>
  );
}

const TICK = 28;

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.white,
    borderRadius: radius.sm,
    padding: spacing.md2,
    gap: spacing.sm,
  },
  cardHead: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  tick: {
    width: TICK,
    height: TICK,
    borderRadius: TICK / 2,
    backgroundColor: colors.accentLight,
    alignItems: "center",
    justifyContent: "center",
  },
  cardTitle: { ...typography.rowTitle, color: colors.text },
  cardBody: { ...typography.bodySmall, color: colors.textBody },
  group: { gap: spacing.xs2 },
  label: { ...typography.labelSmall, color: colors.text },
  price: {
    alignSelf: "flex-start",
    minHeight: spacing.xl + spacing.lg,
    justifyContent: "center",
    paddingHorizontal: spacing.xl,
    borderRadius: radius.chip + spacing.sm,
    backgroundColor: colors.text,
  },
  priceText: { ...typography.label, color: colors.white },
  note: {
    ...typography.caption,
    color: colors.text,
    backgroundColor: colors.accentLight,
    borderRadius: radius.input,
    padding: spacing.md,
    overflow: "hidden",
  },
  noteStrong: { ...typography.labelSmall },
  help: { ...typography.captionSmall, color: colors.textSecondary },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  tipRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  tipField: { flex: 1 },
});
