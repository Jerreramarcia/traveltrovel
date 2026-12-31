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
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  type LayoutChangeEvent,
  type ScrollViewInstance,
  StyleSheet,
  Text as NativeText,
  View,
} from "react-native";
import { useGoBack } from "../../../navigation/useGoBack";
import { AuthScreen, Checkbox, FieldError, TextAction, TextField } from "../../../ui";
import { NeedsNetwork, useIsOnline } from "../../sinconexion";
import { CATEGORIES } from "../categories";
import { FilterChip } from "../parts";
import type { Draft, DraftDetails } from "./api";
import { useDraftAutosave } from "./autosave";
import { useDraftBudget, useMyPlans } from "./hooks";
import { missingFor } from "./missing";
import {
  type DraftTools,
  MissingBar,
  saveErrorKey,
  SaveStatus,
  StepProgress,
  WithDraft,
} from "./parts";
import { suggestCategory, suggestSummary } from "./suggestions";

const MAX_TIPS = 8;
/** Campos de consejo que se pintan de entrada. */
const SHOWN_TIPS = 3;
const PACES = ["tranquilo", "medio", "intenso"] as const;
type Field = "title" | "summary" | "categories";

/** Con los 3 campos de consejo ya pintados. */
const padded = (details: DraftDetails): DraftDetails => ({
  ...details,
  tips: [...details.tips, ...Array<string>(Math.max(0, SHOWN_TIPS - details.tips.length)).fill("")],
});

/** Lo que se guarda: sin los consejos vacíos. */
const cleaned = (details: DraftDetails): DraftDetails => ({
  ...details,
  tips: details.tips.map((tip) => tip.trim()).filter((tip) => tip !== ""),
});

/**
 * «Publicar 2», «Detalles» (boceto Publicar2Gratis, con el aviso de Publicar2): los textos del
 * plan y la casilla «Solicitar la insignia "Plan probado"» (`badgeRequested`, con el
 * autoguardado), con su «Qué significa». El precio es «Gratis»; los de pago son de otras fases.
 * `missing` son los campos que al enviar faltaban (`summary,categories`…). Con `fixing` se ha
 * abierto desde «Corregir»: se guarda y se vuelve allí, sin mover el paso.
 */
export function DetailsScreen({
  planId,
  missing,
  fixing = false,
}: {
  planId: string;
  missing?: string | undefined;
  fixing?: boolean;
}) {
  return (
    <WithDraft planId={planId}>
      {(draft, tools) => <Details draft={draft} tools={tools} missing={missing} fixing={fixing} />}
    </WithDraft>
  );
}

function Details({
  draft,
  tools,
  missing,
  fixing,
}: {
  draft: Draft;
  tools: DraftTools;
  missing: string | undefined;
  fixing: boolean;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const goBack = useGoBack(fixing ? `/mis-planes/${draft.planId}/corregir` : "/publicar");
  const online = useIsOnline();
  const budget = useDraftBudget(draft.planId);
  const [details, setDetails] = useState(() => padded(draft.details));
  const [badgeRequested, setBadgeRequested] = useState(draft.badgeRequested === true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Los campos con su error a la vista: los que faltaron al enviar y los que se han ido a ver.
  const [flagged, setFlagged] = useState(() => new Set((missing ?? "").split(",")));
  const scroll = useRef<ScrollViewInstance>(null);
  const tops = useRef<Partial<Record<Field, number>>>({});

  // Lo que el autor ha tocado él: vacío o no, no se le vuelve a proponer (ni en otra visita).
  const [touched, setTouched] = useState(() => ({
    summary: draft.summaryTouched === true,
    categories: draft.categoriesTouched === true,
  }));
  const touchedFields = {
    ...(touched.summary ? { summaryTouched: true } : {}),
    ...(touched.categories ? { categoriesTouched: true } : {}),
  };
  const current = { ...draft, details: cleaned(details), badgeRequested, ...touchedFields };
  const autosave = useDraftAutosave(draft.planId, current);
  const lacking = missingFor(2, current);

  // Lo propuesto se pone con la pantalla ya abierta: así el autoguardado lo cuenta como cambio.
  // Solo sobre lo vacío y una vez; al corregir un rechazo, nada.
  useEffect(() => {
    if (fixing || draft.summaryTouched === true || draft.details.summary.trim() !== "") return;
    const summary = suggestSummary(draft);
    setDetails((before) => (before.summary.trim() === "" ? { ...before, summary } : before));
    // Solo al abrir: un resumen que el autor borra no vuelve.
  }, []);

  const plans = useMyPlans();
  const suggested = fixing ? null : suggestCategory(draft, plans.data);
  // Ya hay categoría, o ya la ha tocado el autor: no se propone más.
  const categorySettled = useRef(
    draft.details.categories.length > 0 || draft.categoriesTouched === true,
  );
  useEffect(() => {
    if (categorySettled.current || suggested === null) return;
    categorySettled.current = true;
    setDetails((before) =>
      before.categories.length > 0 ? before : { ...before, categories: [suggested] },
    );
  }, [suggested]);

  const set = (patch: Partial<DraftDetails>) => {
    if (patch.categories !== undefined) categorySettled.current = true;
    if (patch.summary !== undefined || patch.categories !== undefined) {
      setTouched((before) => ({
        summary: before.summary || patch.summary !== undefined,
        categories: before.categories || patch.categories !== undefined,
      }));
    }
    setDetails((before) => ({ ...before, ...patch }));
  };
  const errorFor = (field: Field) =>
    flagged.has(field) && lacking.some((one) => one.key === field)
      ? t(`planes.publish.details.missing.${field}`)
      : undefined;
  const placeOf = (field: Field) => ({
    onLayout: (event: LayoutChangeEvent) => {
      tops.current[field] = event.nativeEvent.layout.y;
    },
  });
  const goTo = (field: Field) => {
    setFlagged((before) => new Set([...before, field]));
    scroll.current?.scrollTo({ y: tops.current[field] ?? 0, animated: true });
  };

  const next = async () => {
    setSending(true);
    setError(null);
    const result = await tools.save({
      ...(fixing ? {} : { step: 3 }),
      details: cleaned(details),
      badgeRequested,
      ...touchedFields,
    });
    setSending(false);
    if (!result.ok) setError(t(saveErrorKey(result.status)));
    else if (fixing) goBack();
    else router.push(`/publicar/${draft.planId}/paradas`);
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
      label={t(fixing ? "planes.mine.fix.label" : "planes.publish.details.step")}
      title={t("planes.publish.details.title")}
      titleSize="largeTitle"
      subtitle={t("planes.publish.details.subtitle")}
      onBack={goBack}
      gap={spacing.md}
      scrollRef={scroll}
      notice={
        <>
          {fixing ? null : <StepProgress step={2} />}
          <SaveStatus autosave={autosave} />
        </>
      }
      footer={
        <>
          {error === null ? null : <FieldError message={error} />}
          <MissingBar
            missing={lacking}
            onGo={(target) => {
              if ("field" in target) goTo(target.field as Field);
            }}
          />
          <Button
            label={t(fixing ? "planes.mine.fix.saveDetails" : "planes.publish.continue")}
            // Al corregir se guarda un campo: lo que falte de otros lo dice «Corregir».
            disabled={!online || sending || (!fixing && lacking.length > 0)}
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
      <View {...placeOf("title")}>
        <TextField
          label={t("planes.publish.details.name")}
          value={details.title}
          maxLength={90}
          onChangeText={(title) => {
            set({ title });
          }}
          error={errorFor("title")}
        />
      </View>
      <View style={styles.group}>
        <NativeText style={styles.label}>{t("planes.publish.details.price")}</NativeText>
        <NativeText style={styles.priceText}>{t("planes.plan.prices.gratis")}</NativeText>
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
      <View style={styles.group}>
        <Checkbox
          panel
          label={t("planes.publish.details.badge")}
          description={t("planes.publish.details.badgeHelp")}
          checked={badgeRequested}
          onChange={setBadgeRequested}
        />
        <TextAction
          size="label"
          label={t("planes.publish.details.badgeWhat")}
          onPress={() => {
            router.push("/plan-probado");
          }}
        />
      </View>
      <View {...placeOf("summary")}>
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
      </View>
      <TextField
        label={t("planes.plan.forWhom")}
        value={details.forWhom}
        maxLength={300}
        multiline
        onChangeText={(forWhom) => {
          set({ forWhom });
        }}
      />
      <View style={styles.group} {...placeOf("categories")}>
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
        {errorFor("categories") === undefined ? null : (
          <FieldError message={t("planes.publish.details.missing.categories")} />
        )}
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
          {t("planes.publish.details.tipsHelp", { max: MAX_TIPS })}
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
  priceText: { ...typography.secondary, color: colors.text },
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
