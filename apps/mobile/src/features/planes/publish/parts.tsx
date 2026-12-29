import { colors, radius, spacing } from "@app/ui";
import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { OfflineBanner, useIsOnline } from "../../sinconexion";
import { StateScreen } from "../../sistema";
import { ApiFailure } from "../../viajes";
import type { Draft } from "./api";
import { exposedOriginal } from "./blurredCopies";
import { type SaveFailure, useDraft } from "./hooks";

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
  const { query } = tools;
  if (query.data !== undefined) return <>{children(query.data, tools)}</>;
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
});
