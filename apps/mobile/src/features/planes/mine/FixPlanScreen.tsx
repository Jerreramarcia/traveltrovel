import { borderWidth, Button, colors, controlHeight, radius, spacing, typography } from "@app/ui";
import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { useGoBack } from "../../../navigation/useGoBack";
import { AuthScreen, FieldError } from "../../../ui";
import { NeedsNetwork, useIsOnline } from "../../sinconexion";
import { StateScreen } from "../../sistema";
import { FilterChip } from "../parts";
import type { Draft, DraftStop, MyPlan } from "../publish/api";
import { useSaveOnLeave } from "../publish/hooks";
import { type DraftTools, saveErrorKey, WithDraft } from "../publish/parts";
import { PlanImage } from "./parts";
import { WithMyPlan } from "./PlanStatusScreen";
import { photoFixHref } from "./state";

const PRICES = ["gratis", "€", "€€", "€€€"] as const;
type Price = (typeof PRICES)[number];

/**
 * «Corregir plan» (boceto CorregirPlan): cada cosa marcada, con lo que la arregla. El nivel de
 * precio se pone aquí; lo demás, en el paso de publicar que toca. Se reenvía desde el paso 4, que
 * es donde está la casilla.
 */
export function FixPlanScreen({ planId }: { planId: string }) {
  return (
    <WithMyPlan planId={planId}>
      {(plan) =>
        plan.rejection === null ? (
          <NothingToFix />
        ) : (
          <WithDraft planId={planId}>
            {(draft, tools) => <Fix plan={plan} draft={draft} tools={tools} />}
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

function Fix({ plan, draft, tools }: { plan: MyPlan; draft: Draft; tools: DraftTools }) {
  const { t } = useTranslation();
  const router = useRouter();
  const goBack = useGoBack(`/mis-planes/${plan.id}`);
  const online = useIsOnline();
  const [prices, setPrices] = useState<Record<string, Price>>({});
  const [sending, setSending] = useState(false);
  // Además del estado: dos toques seguidos llegan antes de que se vuelva a pintar.
  const saving = useRef(false);
  const [error, setError] = useState<string | null>(null);

  // Los precios puestos aquí y aún sin guardar, sobre lo último que haya del borrador.
  const pending = () => {
    if (Object.keys(prices).length === 0) return null;
    return {
      itinerary: (tools.cached() ?? draft).itinerary.map((day) => ({
        ...day,
        stops: day.stops.map((stop) => ({
          ...stop,
          priceLevel: prices[stop.id] ?? stop.priceLevel,
        })),
      })),
    };
  };
  useSaveOnLeave(pending, tools.save);

  // Antes de ir a otro paso: que allí se vea lo puesto y no lo pise lo de aquí.
  const go = async (href: `/publicar/${string}`) => {
    if (saving.current) return;
    setError(null);
    const patch = pending();
    if (patch !== null) {
      saving.current = true;
      setSending(true);
      try {
        const result = await tools.save(patch);
        if (!result.ok) {
          setError(t(saveErrorKey(result.status)));
          return;
        }
        setPrices({});
      } catch {
        setError(t("planes.publish.errors.save"));
        return;
      } finally {
        // Pase lo que pase se puede volver a intentar.
        saving.current = false;
        setSending(false);
      }
    }
    router.push(href);
  };

  const reasons = plan.rejection?.reasons ?? [];
  const all = draft.itinerary.flatMap((day) => day.stops);
  const stopsOf = (ids: readonly string[] | undefined) =>
    all.filter((stop) => ids?.includes(stop.id) === true);
  // La parada de una foto rechazada: el motivo no la dice; se busca en lo elegido del borrador o,
  // si el motivo señala una sola parada, es esa.
  const stopOfPhoto = (mediaId: string, named: readonly string[] | undefined) => {
    const chosen = draft.selection.find((one) => one.source.mediaId === mediaId)?.stopId;
    const marked = stopsOf(named);
    return chosen ?? (marked.length === 1 ? marked[0]?.id : undefined);
  };
  const stopsHref = `/publicar/${plan.id}/paradas` as const;
  const detailsHref = `/publicar/${plan.id}/detalles` as const;

  // Sin paradas marcadas, las que no tienen precio; si todas lo tienen, todas.
  const priceStops = (ids: readonly string[] | undefined): DraftStop[] => {
    const marked = stopsOf(ids);
    if (marked.length > 0) return marked;
    const without = all.filter((stop) => stop.priceLevel === null);
    return without.length > 0 ? without : all;
  };

  return (
    <AuthScreen
      label={t("planes.mine.fix.label")}
      title={t("planes.mine.fix.title", { title: plan.title })}
      titleSize="largeTitle"
      subtitle={t("planes.mine.fix.subtitle", { count: reasons.length })}
      onBack={goBack}
      gap={spacing.sm}
      footer={
        <>
          {error === null ? null : <FieldError message={error} />}
          <Button
            label={t("planes.mine.fix.resend")}
            disabled={!online || sending}
            onPress={() => void go(`/publicar/${plan.id}/revisar`)}
          />
          <NeedsNetwork />
        </>
      }
    >
      {reasons.map((item, position) => (
        <View key={position} style={styles.section}>
          <NativeText accessibilityRole="header" style={styles.heading}>
            {t(`planes.mine.fix.sections.${item.reason}`)}
          </NativeText>
          {item.reason === "missing_prices" ? (
            priceStops(item.stopIds).map((stop) => (
              <View key={stop.id} style={styles.price}>
                <NativeText style={styles.name}>{stop.name}</NativeText>
                <View accessibilityRole="radiogroup" style={styles.chips}>
                  {PRICES.map((price) => (
                    <FilterChip
                      key={price}
                      radio
                      label={t(`planes.plan.prices.${price}`)}
                      accessibilityLabel={`${stop.name}: ${t(`planes.plan.prices.${price}`)}`}
                      selected={(prices[stop.id] ?? stop.priceLevel) === price}
                      onPress={() => {
                        setPrices((current) => ({ ...current, [stop.id]: price }));
                      }}
                    />
                  ))}
                </View>
              </View>
            ))
          ) : (
            <>
              {stopsOf(item.stopIds).map((stop) => (
                <Row
                  key={stop.id}
                  title={stop.name}
                  action={t("planes.mine.fix.correct")}
                  label={t("planes.mine.fix.correctStop", { name: stop.name })}
                  onPress={() =>
                    void go(
                      item.reason === "photos_not_own" ? photoFixHref(plan.id, stop.id) : stopsHref,
                    )
                  }
                />
              ))}
              {(item.mediaIds ?? []).map((mediaId, index) => {
                const name = t("planes.mine.photo", { number: index + 1 });
                return (
                  <Row
                    key={mediaId}
                    image={<PlanImage planId={plan.id} mediaId={mediaId} size={THUMB} />}
                    title={name}
                    hint={t("planes.mine.fix.changeHint")}
                    action={t("planes.mine.fix.change")}
                    label={t("planes.mine.fix.changePhoto", { name })}
                    onPress={() =>
                      void go(photoFixHref(plan.id, stopOfPhoto(mediaId, item.stopIds)))
                    }
                  />
                );
              })}
              {stopsOf(item.stopIds).length + (item.mediaIds ?? []).length > 0 ? null : (
                <Row
                  title={t(`planes.mine.reasons.${item.reason}.body`)}
                  action={
                    item.reason === "photos_not_own"
                      ? t("planes.mine.fix.checkPhotos")
                      : t("planes.mine.fix.checkTexts")
                  }
                  onPress={() =>
                    void go(item.reason === "photos_not_own" ? photoFixHref(plan.id) : detailsHref)
                  }
                />
              )}
            </>
          )}
        </View>
      ))}
      {plan.rejection?.note == null ? null : (
        <NativeText style={styles.hint}>
          {t("planes.mine.rejected.note")}: {plan.rejection.note}
        </NativeText>
      )}
    </AuthScreen>
  );
}

function Row({
  image,
  title,
  hint,
  action,
  label,
  onPress,
}: {
  image?: React.ReactNode;
  title: string;
  hint?: string;
  action: string;
  label?: string;
  onPress: () => void;
}) {
  return (
    <View style={styles.row}>
      {image}
      <View style={styles.texts}>
        <NativeText style={styles.name}>{title}</NativeText>
        {hint === undefined ? null : <NativeText style={styles.hint}>{hint}</NativeText>}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label ?? action}
        onPress={onPress}
        style={styles.action}
      >
        <NativeText style={styles.actionLabel}>{action}</NativeText>
      </Pressable>
    </View>
  );
}

const THUMB = 48;

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  heading: { ...typography.labelSmall, color: colors.textSecondary },
  price: { gap: spacing.xs2 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.white,
    borderRadius: radius.chip,
    padding: spacing.sm2,
  },
  texts: { flex: 1, minWidth: 0 },
  name: { ...typography.rowTitle, color: colors.text },
  hint: { ...typography.captionSmall, color: colors.textSecondary },
  action: {
    minHeight: controlHeight.min,
    justifyContent: "center",
    paddingHorizontal: spacing.md,
    borderRadius: radius.chip + spacing.sm,
    borderWidth: borderWidth.strong,
    borderColor: colors.text,
  },
  actionLabel: { ...typography.labelSmall, color: colors.text },
});
