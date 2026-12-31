import { colors, fonts, radius, spacing, typography } from "@app/ui";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import type { RatingSummary as Summary } from "./api";
import { Stars } from "./Stars";

const BARS = [5, 4, 3, 2, 1] as const;
const BAR_HEIGHT = 6;

/** La nota con un decimal y coma: 4,86 es «4,9» (la API la da sin redondear). */
export function formatRating(average: number): string {
  return average.toFixed(1).replace(".", ",");
}

/**
 * La nota de un plan (boceto Resenas): la media con un decimal, sus estrellas, el número de
 * reseñas y las barras de 5 a 1. Sin reseñas no pinta nada: la nota no se enseña vacía.
 */
export function RatingSummary({ summary }: { summary: Summary }) {
  const { t } = useTranslation();
  if (summary.count === 0 || summary.average === null) return null;
  const { average, count, histogram } = summary;
  return (
    <View style={styles.card}>
      <View
        accessible
        accessibilityLabel={`${t("comunidad.rating.average", { average: formatRating(average) })}, ${t("comunidad.rating.count", { count })}`}
        style={styles.total}
      >
        <NativeText style={styles.average}>{formatRating(average)}</NativeText>
        <Stars value={average} size={14} />
        <NativeText style={styles.count}>{t("comunidad.rating.count", { count })}</NativeText>
      </View>
      <View style={styles.bars}>
        {BARS.map((stars) => {
          const reviews = histogram[stars];
          const share = Math.round((reviews / count) * 100);
          return (
            <View
              key={stars}
              testID={`rating-bar-${String(stars)}`}
              accessible
              accessibilityLabel={`${t("comunidad.rating.stars", { count: stars })}: ${t("comunidad.rating.count", { count: reviews })}`}
              style={styles.bar}
            >
              <NativeText style={styles.barLabel}>{stars}</NativeText>
              <View style={styles.track}>
                <View
                  testID={`rating-fill-${String(stars)}`}
                  style={[styles.fill, { width: `${String(share)}%` }]}
                />
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.lg,
    backgroundColor: colors.white,
    borderRadius: radius.sm,
    padding: spacing.md,
  },
  total: { alignItems: "center" },
  average: { fontFamily: fonts.heading, fontSize: 40, lineHeight: 44, color: colors.text },
  count: { ...typography.captionTiny, color: colors.textSecondary, marginTop: spacing.xxs },
  bars: { flex: 1, gap: spacing.xs },
  bar: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  barLabel: { ...typography.captionTiny, color: colors.textSecondary, minWidth: 10 },
  track: {
    flex: 1,
    height: BAR_HEIGHT,
    borderRadius: BAR_HEIGHT / 2,
    backgroundColor: colors.border,
  },
  fill: { height: BAR_HEIGHT, borderRadius: BAR_HEIGHT / 2, backgroundColor: colors.star },
});
