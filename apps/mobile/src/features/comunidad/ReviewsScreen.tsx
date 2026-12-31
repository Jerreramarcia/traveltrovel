import { Button, CircleIconButton, colors, SegmentedTabs, spacing, typography } from "@app/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, FlatList, StyleSheet, Text as NativeText, View } from "react-native";
import { useGoBack } from "../../navigation/useGoBack";
import { QueryErrorCard } from "../../ui";
import { type PlanDetail, WithPlan } from "../planes";
import type { ReviewFilter } from "./api";
import { useReviews } from "./hooks";
import { RatingSummary } from "./RatingSummary";
import { useReviewActions, useWriteAction } from "./reviewActions";
import { ReviewCard } from "./ReviewCard";

/**
 * Las reseñas de un plan (boceto Resenas): la nota con sus barras, «Todas» y «Con fotos» (siempre
 * de la más reciente a la más antigua), la lista por páginas y, abajo, «Escribir reseña» con la
 * misma regla que la ficha. Pública: sin cuenta se leen y escribir lleva a «Crea tu cuenta».
 */
export function ReviewsScreen({ planId }: { planId: string }) {
  return <WithPlan planId={planId}>{(plan) => <Reviews plan={plan} />}</WithPlan>;
}

function Reviews({ plan }: { plan: PlanDetail }) {
  const { t } = useTranslation();
  const goBack = useGoBack(`/planes/${plan.id}`);
  const [filter, setFilter] = useState<ReviewFilter>("all");
  const query = useReviews(plan.id, filter);
  // La nota y el permiso no dependen del filtro: los de «Todas» no parpadean al cambiarlo.
  const all = useReviews(plan.id);
  const summary = all.summary ?? query.summary;
  const write = useWriteAction(plan.id, all.permission ?? query.permission);
  const { handlers, dialog } = useReviewActions(plan.id);
  const { reviews, hasNextPage, isFetchingNextPage, fetchNextPage } = query;

  const header = (
    <View style={styles.header}>
      <View style={styles.top}>
        <CircleIconButton
          icon="chevron-left"
          accessibilityLabel={t("comunidad.reviews.back")}
          onPress={goBack}
        />
        <NativeText style={styles.label}>{t("comunidad.reviews.screen")}</NativeText>
      </View>
      <NativeText accessibilityRole="header" style={styles.title}>
        {plan.title}
      </NativeText>
      {summary === undefined ? null : <RatingSummary summary={summary} />}
      <View style={styles.tabs}>
        <SegmentedTabs
          items={[
            { value: "all", label: t("comunidad.reviews.all") },
            { value: "photos", label: t("comunidad.reviews.photos") },
          ]}
          value={filter}
          onChange={setFilter}
        />
        <NativeText style={styles.order}>{t("comunidad.reviews.recent")}</NativeText>
      </View>
    </View>
  );

  const empty = query.isError ? (
    <QueryErrorCard
      message={t("state.errorBody")}
      onRetry={() => {
        void query.refetch();
      }}
    />
  ) : reviews === undefined ? (
    <ActivityIndicator color={colors.accent} />
  ) : (
    <NativeText style={styles.empty}>
      {t(filter === "photos" ? "comunidad.reviews.emptyPhotos" : "comunidad.reviews.empty")}
    </NativeText>
  );

  return (
    <View style={styles.screen}>
      <FlatList
        testID="reviews-list"
        data={reviews ?? []}
        keyExtractor={(review) => review.id}
        renderItem={({ item }) => <ReviewCard review={item} {...handlers(item)} />}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        ListFooterComponent={
          isFetchingNextPage ? <ActivityIndicator color={colors.accent} /> : undefined
        }
        ItemSeparatorComponent={Separator}
        contentContainerStyle={styles.content}
        onEndReachedThreshold={0.5}
        onEndReached={() => {
          if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
        }}
      />
      {write === null ? null : (
        <View style={styles.footer}>
          {write.kind === "button" ? (
            <Button variant="ink" label={write.label} onPress={write.onPress} />
          ) : (
            <NativeText style={styles.only}>{write.text}</NativeText>
          )}
        </View>
      )}
      {dialog}
    </View>
  );
}

function Separator() {
  return <View style={styles.separator} />;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: spacing.lg3, paddingTop: spacing.lg3, paddingBottom: spacing.xl },
  header: { gap: spacing.md, marginBottom: spacing.sm2 },
  top: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginBottom: spacing.xxs },
  label: { ...typography.caption, flex: 1, color: colors.textSecondary },
  title: { ...typography.heading, color: colors.text },
  tabs: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  order: { ...typography.captionTiny, color: colors.textSecondary },
  separator: { height: spacing.sm },
  empty: { ...typography.secondary, color: colors.textSecondary },
  footer: {
    backgroundColor: colors.white,
    borderTopColor: colors.border,
    borderTopWidth: 1,
    paddingTop: spacing.md,
    paddingHorizontal: spacing.lg3,
    paddingBottom: spacing.lg,
  },
  only: { ...typography.caption, color: colors.textSecondary, textAlign: "center" },
});
