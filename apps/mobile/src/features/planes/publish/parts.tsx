import { colors, controlHeight, radius, spacing, typography } from "@app/ui";
import { useRouter } from "expo-router";
import { Fragment, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { OfflineBanner, useIsOnline } from "../../sinconexion";
import { StateScreen } from "../../sistema";
import { ApiFailure } from "../../viajes";
import type { Draft } from "./api";
import { exposedOriginal } from "./blurredCopies";
import type { useDraftAutosave } from "./autosave";
import { type SaveFailure, useDraft, useDraftReloads } from "./hooks";
import type { Missing } from "./missing";

const STEPS = 4;
const BAR = 5;

/** Los cuatro tramos de avance del asistente, y el aviso de sin conexión debajo. */
export function StepProgress({ step }: { step: number }) {
  return (
    <View style={styles.wrap}>
      <View style={styles.bars} importantForAccessibility="no-hide-descendants">
        {Array.from({ length: STEPS }, (_, index) => (
          <View key={index} style={[styles.bar, index < step && styles.done]} />
        ))}
      </View>
      <OfflineBanner />
    </View>
  );
}

/** Bajo la cabecera cuando lo escrito no se ha podido guardar. */
export function SaveStatus({ autosave }: { autosave: ReturnType<typeof useDraftAutosave> }) {
  const { t } = useTranslation();
  if (autosave.state !== "failed") return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("planes.publish.unsaved")}
      accessibilityLiveRegion="polite"
      onPress={autosave.retry}
      style={styles.warning}
    >
      <NativeText style={styles.warningText}>{t("planes.publish.unsaved")}</NativeText>
    </Pressable>
  );
}

/** «Te falta: …», junto a «Continuar»; cada falta lleva a su campo o a su parada. */
export function MissingBar({
  missing,
  onGo,
}: {
  missing: Missing[];
  onGo: (target: Missing["target"]) => void;
}) {
  const { t } = useTranslation();
  // Con una sola falta de parada se subraya «Ver», como en el boceto PublicarFalta.
  const see = missing.length === 1 && missing[0] !== undefined && "stopId" in missing[0].target;
  if (missing.length === 0) return null;
  return (
    <View testID="missing-bar" style={[styles.warning, styles.missing]}>
      <NativeText style={styles.warningText}>{t("planes.publish.youLack")}</NativeText>
      {missing.map((one, index) => (
        <Pressable
          key={one.key}
          accessibilityRole="button"
          accessibilityLabel={one.label}
          onPress={() => {
            onGo(one.target);
          }}
          style={styles.lack}
        >
          <NativeText style={styles.warningText}>
            <NativeText style={see ? undefined : styles.underline}>{one.label}</NativeText>
            {index < missing.length - 1 ? ", " : ""}
            {see ? " · " : ""}
            {see ? (
              <NativeText style={styles.underline}>{t("planes.publish.see")}</NativeText>
            ) : null}
          </NativeText>
        </Pressable>
      ))}
    </View>
  );
}

export type DraftTools = ReturnType<typeof useDraft>;

/**
 * Pinta `children` con el borrador cargado; mientras carga o si falla, un estado a pantalla
 * completa. Publicar necesita conexión.
 */
export function WithDraft({
  planId,
  children,
}: {
  planId: string;
  children: (draft: Draft, tools: DraftTools) => ReactNode;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const online = useIsOnline();
  const tools = useDraft(planId);
  const reloads = useDraftReloads(planId);
  const { query } = tools;
  // Recargado por un 412: la pantalla se vuelve a montar con lo último del servidor.
  if (query.data !== undefined)
    return <Fragment key={reloads}>{children(query.data, tools)}</Fragment>;
  const retry = { label: t("state.retry"), onPress: () => void query.refetch() };
  if (!online) return <StateScreen kind="offline" primary={retry} />;
  if (query.isError) {
    if (query.error instanceof ApiFailure && query.error.status === 404) {
      return (
        <StateScreen
          kind="error"
          title={t("planes.publish.notFoundTitle")}
          message={t("planes.publish.notFoundBody")}
          primary={{
            label: t("planes.publish.toMyPlans"),
            onPress: () => {
              router.dismissTo("/mis-planes");
            },
          }}
        />
      );
    }
    return <StateScreen kind="error" primary={retry} />;
  }
  return <StateScreen kind="loading" />;
}

/** El texto de por qué no se ha podido guardar. */
export const saveErrorKey = (status: number) =>
  status === 409
    ? ("planes.publish.errors.inReview" as const)
    : status === 412
      ? ("planes.publish.errors.changedElsewhere" as const)
      : status === 0
        ? ("planes.publish.errors.offline" as const)
        : ("planes.publish.errors.save" as const);

/**
 * El texto de por qué no se ha podido guardar `draft`. Si la API rechaza la original de una foto
 * difuminada (`PLAN_ORIGINAL_BLURRED`), dice en qué paradas está: las de lo que se mandó.
 */
export function useSaveErrorText() {
  const { t } = useTranslation();
  return (draft: Draft, failure: SaveFailure): string => {
    if (failure.code !== "PLAN_ORIGINAL_BLURRED") return t(saveErrorKey(failure.status));
    const raw = failure.details?.["mediaIds"];
    const ids = new Set(Array.isArray(raw) ? raw.filter((id) => typeof id === "string") : []);
    const sent = failure.sent ?? draft;
    const stopIds = new Set(
      sent.selection.flatMap((item) => {
        const original = exposedOriginal(draft, item);
        return original !== null && (ids.size === 0 || ids.has(original)) ? [item.stopId] : [];
      }),
    );
    const names = sent.itinerary
      .flatMap((day) => day.stops)
      .filter((stop) => stopIds.has(stop.id))
      .map((stop) => `«${stop.name}»`);
    if (names.length === 0) return t(saveErrorKey(failure.status));
    return t("planes.publish.errors.originalBlurred", {
      count: Math.max(ids.size, 1),
      stops: names.join(", "),
    });
  };
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm, marginBottom: spacing.lg },
  bars: { flexDirection: "row", gap: spacing.xs2 },
  bar: { flex: 1, height: BAR, borderRadius: radius.sm, backgroundColor: colors.border },
  done: { backgroundColor: colors.accent },
  warning: {
    minHeight: controlHeight.min,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.md,
    borderRadius: radius.sm,
    backgroundColor: colors.warningLight,
  },
  warningText: { ...typography.labelSmall, color: colors.warning },
  missing: { flexDirection: "row", flexWrap: "wrap" },
  lack: { minHeight: controlHeight.min, justifyContent: "center" },
  underline: { textDecorationLine: "underline" },
});
