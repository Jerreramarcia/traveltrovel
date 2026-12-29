import { colors, radius, spacing, StatusBadge, typography } from "@app/ui";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { useGoBack } from "../../../navigation/useGoBack";
import { AppRefreshControl, AuthScreen } from "../../../ui";
import { OfflineBanner, useIsOnline } from "../../sinconexion";
import { StateScreen } from "../../sistema";
import { ApiFailure } from "../../viajes";
import { PlanImage } from "../mine/parts";
import type { MyPlan } from "../publish/api";
import { useReviewQueue } from "./hooks";

/** La cola de planes enviados, el más antiguo primero. Solo cuentas revisoras; sin boceto. */
export function ReviewQueueScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const goBack = useGoBack("/perfil");
  const online = useIsOnline();
  const query = useReviewQueue();
  if (query.data === undefined) {
    const retry = { label: t("state.retry"), onPress: () => void query.refetch() };
    if (!online) return <StateScreen kind="offline" primary={retry} />;
    if (query.error instanceof ApiFailure && query.error.status === 404) {
      return (
        <StateScreen
          kind="error"
          title={t("planes.review.noAccessTitle")}
          message={t("planes.review.noAccessBody")}
          primary={{
            label: t("planes.review.toProfile"),
            onPress: () => {
              router.dismissTo("/perfil");
            },
          }}
        />
      );
    }
    return query.isError ? (
      <StateScreen kind="error" primary={retry} />
    ) : (
      <StateScreen kind="loading" />
    );
  }
  return (
    <AuthScreen
      label={t("planes.review.label")}
      title={t("planes.review.title")}
      titleSize="largeTitle"
      subtitle={t("planes.review.subtitle")}
      onBack={goBack}
      gap={spacing.sm}
      notice={<OfflineBanner />}
      refreshControl={
        <AppRefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} />
      }
    >
      {query.data.length === 0 ? (
        <NativeText style={styles.note}>{t("planes.review.empty")}</NativeText>
      ) : null}
      {query.data.map((plan) => (
        <Entry key={plan.id} plan={plan} />
      ))}
    </AuthScreen>
  );
}

function Entry({ plan }: { plan: MyPlan }) {
  const { t } = useTranslation();
  const router = useRouter();
  const facts = [
    plan.author.name,
    t("planes.plan.days", { count: plan.days }),
    t("planes.plan.stops", { count: plan.stops }),
  ].join(" · ");
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("planes.review.open", { title: plan.title })}
      onPress={() => {
        router.push(`/revision/${plan.id}`);
      }}
      style={styles.entry}
    >
      <PlanImage
        planId={plan.id}
        mediaId={plan.cover?.id ?? null}
        video={plan.cover?.kind === "video"}
        size={THUMB}
      />
      <View style={styles.texts}>
        <NativeText style={styles.title}>{plan.title}</NativeText>
        <NativeText style={styles.line}>{facts}</NativeText>
      </View>
      {plan.publishedVersion === null ? null : (
        <View>
          <StatusBadge label={t("planes.review.newVersion")} tone="warning" />
        </View>
      )}
    </Pressable>
  );
}

const THUMB = 64;

const styles = StyleSheet.create({
  note: { ...typography.secondary, color: colors.textSecondary },
  entry: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: 44,
    backgroundColor: colors.white,
    borderRadius: radius.chip,
    padding: spacing.md,
  },
  texts: { flex: 1, minWidth: 0 },
  title: { ...typography.rowTitle, color: colors.text },
  line: { ...typography.captionSmall, color: colors.textSecondary },
});
