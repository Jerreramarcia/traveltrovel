import { Button, colors, spacing, typography } from "@app/ui";
import { type Href, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { useReviews } from "./hooks";
import { formatRating } from "./RatingSummary";
import { useReviewActions, useWriteAction } from "./reviewActions";
import { ReviewCard } from "./ReviewCard";
import { Stars } from "./Stars";

/** Reseñas que enseña la ficha: las más recientes. */
const RECENT = 2;

/**
 * La nota compacta bajo el título de la ficha («4,9 · 94 reseñas»), que abre Reseñas. Sin reseñas
 * no sale (la nota no se enseña vacía).
 */
export function PlanRating({ planId }: { planId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const { summary } = useReviews(planId);
  if (summary === undefined || summary.average === null || summary.count === 0) return null;
  const average = formatRating(summary.average);
  const count = t("comunidad.rating.count", { count: summary.count });
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${t("comunidad.rating.average", { average })}, ${count}. ${t("comunidad.reviews.open")}`}
      onPress={() => {
        router.push(`/planes/${planId}/resenas` as Href);
      }}
      style={styles.rating}
    >
      <Stars value={summary.average} size={14} />
      <NativeText style={styles.ratingText}>
        {t("comunidad.reviews.compact", { average, count })}
      </NativeText>
    </Pressable>
  );
}

/**
 * El bloque «Reseñas» de la ficha (spec §2.2.6): las 2 más recientes, «Ver las N reseñas» y el
 * botón de escribir o editar la mía; a quien no viajó con el plan, el texto de quién puede reseñar.
 * Sin reseñas y sin nada que ofrecer, no sale.
 */
export function PlanReviews({ planId }: { planId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const { reviews, summary, permission } = useReviews(planId);
  const write = useWriteAction(planId, permission);
  const { handlers, dialog } = useReviewActions(planId);
  const count = summary?.count ?? 0;
  if (reviews === undefined || (count === 0 && write === null)) return null;
  return (
    <View style={styles.block}>
      <NativeText accessibilityRole="header" style={styles.section}>
        {t("comunidad.reviews.section")}
      </NativeText>
      {count === 0 ? (
        <NativeText style={styles.empty}>{t("comunidad.reviews.empty")}</NativeText>
      ) : null}
      {reviews.slice(0, RECENT).map((review) => (
        <ReviewCard key={review.id} review={review} {...handlers(review)} />
      ))}
      {count === 0 ? null : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("comunidad.reviews.seeAll", { count })}
          onPress={() => {
            router.push(`/planes/${planId}/resenas` as Href);
          }}
          style={styles.link}
        >
          <NativeText style={styles.linkText}>
            {t("comunidad.reviews.seeAll", { count })}
          </NativeText>
        </Pressable>
      )}
      {write?.kind === "button" ? (
        <Button variant="secondary" label={write.label} onPress={write.onPress} />
      ) : null}
      {write?.kind === "text" ? <NativeText style={styles.only}>{write.text}</NativeText> : null}
      {dialog}
    </View>
  );
}

const styles = StyleSheet.create({
  rating: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs2,
    alignSelf: "flex-start",
    minHeight: 44,
    marginVertical: -spacing.sm,
  },
  ratingText: { ...typography.labelSmall, color: colors.text },
  block: { gap: spacing.sm },
  section: { ...typography.headline, fontSize: 18, lineHeight: 20, color: colors.text },
  empty: { ...typography.secondary, color: colors.textSecondary },
  link: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
  linkText: { ...typography.bodySmall, fontWeight: "600", color: colors.accent },
  only: { ...typography.caption, color: colors.textSecondary },
});
