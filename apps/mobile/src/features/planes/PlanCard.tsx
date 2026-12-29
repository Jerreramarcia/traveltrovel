import {
  colors,
  hitSlopTo44,
  Icon,
  iconSize,
  coverGradientFor,
  coverGradientPoints,
  coverScrim,
  layout,
  radius,
  spacing,
  typography,
} from "@app/ui";
import { LinearGradient } from "expo-linear-gradient";
import { useTranslation } from "react-i18next";
import { Image, Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { type PlanSummary, planMediaUri } from "./api";
import { useSavedThumb } from "./offline";

export type PlanCardVariant = "featured" | "row" | "tile" | "saved";

export type PlanCardProps = {
  plan: PlanSummary;
  /** `featured`: portada grande de Descubrir; `row`: fila de Buscar; `tile`: ficha de una fila de categoría. */
  variant: PlanCardVariant;
  onPress: () => void;
  /** Ancho de la ficha (solo `tile`; en una fila de dos son la mitad cada una). */
  width?: number;
  /** `saved` (Guardados): el corazón rojo que quita el plan de guardados. */
  onUnsave?: () => void;
  unsaveLabel?: string;
};

// Altura de las portadas de los bocetos: grande de Descubrir (170) y ficha de categoría (120).
const FEATURED_HEIGHT = 170;
const SAVED_HEIGHT = 176;
const HEART = 36;
const TILE_HEIGHT = 120;
const SCRIM_START = { x: 0, y: 0 } as const;
const SCRIM_END = { x: 0, y: 1 } as const;

/** Portada: la foto del plan si la tiene o, si no, el degradado de siempre para ese plan. */
function Cover({ plan }: { plan: PlanSummary }) {
  const savedThumb = useSavedThumb();
  const saved = plan.cover === null ? null : savedThumb(plan.id, plan.cover.id);
  return (
    <>
      <LinearGradient
        colors={coverGradientFor(plan.id)}
        start={coverGradientPoints.start}
        end={coverGradientPoints.end}
        style={StyleSheet.absoluteFill}
      />
      {plan.cover !== null && plan.cover.kind === "photo" ? (
        <Image
          testID={`plan-cover-${plan.id}`}
          accessibilityIgnoresInvertColors
          source={{ uri: saved ?? planMediaUri(plan.id, plan.cover.id, "miniatura") }}
          resizeMode="cover"
          style={StyleSheet.absoluteFill}
        />
      ) : null}
    </>
  );
}

/** Tarjeta de un plan en Descubrir y en Buscar (bocetos Descubrir y Buscar, sin precios). */
export function PlanCard({ plan, variant, onPress, width, onUnsave, unsaveLabel }: PlanCardProps) {
  const { t } = useTranslation();
  const days = t("planes.card.days", { count: plan.days });
  // Autor y viajeros («Marta R. · 126 viajeros»); sin usos, solo el autor.
  const byline =
    plan.uses === 0
      ? plan.author.name
      : `${plan.author.name} · ${t("planes.card.travelers", { count: plan.uses })}`;
  const label = t("planes.card.label", { title: plan.title, days });
  if (variant === "tile") {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        testID={`plan-card-${plan.id}`}
        onPress={onPress}
        style={[styles.tile, width === undefined ? styles.tileFlex : { width }]}
      >
        <View style={styles.tileCover}>
          <Cover plan={plan} />
        </View>
        <NativeText numberOfLines={2} style={styles.tileTitle}>
          {plan.title}
        </NativeText>
        <NativeText numberOfLines={1} style={styles.tileByline}>
          {byline}
        </NativeText>
      </Pressable>
    );
  }
  if (variant === "saved") {
    return (
      <View style={styles.savedBox}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          testID={`plan-card-${plan.id}`}
          onPress={onPress}
          style={styles.saved}
        >
          <Cover plan={plan} />
          <LinearGradient
            colors={coverScrim}
            start={SCRIM_START}
            end={SCRIM_END}
            style={styles.scrimSaved}
          />
          <View style={styles.textsSaved}>
            <NativeText numberOfLines={2} style={styles.titleSaved}>
              {plan.title}
            </NativeText>
            <NativeText numberOfLines={1} style={styles.detailSaved}>
              {byline}
            </NativeText>
          </View>
        </Pressable>
        {onUnsave === undefined ? null : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={unsaveLabel ?? label}
            testID={`plan-unsave-${plan.id}`}
            onPress={onUnsave}
            hitSlop={hitSlopTo44(HEART)}
            style={styles.heart}
          >
            <Icon
              name="heart"
              size={iconSize.text}
              color={colors.danger}
              fill={colors.danger}
              strokeWidth={2}
            />
          </Pressable>
        )}
      </View>
    );
  }
  const featured = variant === "featured";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={`plan-card-${plan.id}`}
      onPress={onPress}
      style={[styles.card, featured ? styles.featured : styles.row]}
    >
      <Cover plan={plan} />
      <LinearGradient
        colors={coverScrim}
        start={SCRIM_START}
        end={SCRIM_END}
        style={featured ? styles.scrimFeatured : styles.scrimRow}
      />
      <View style={featured ? styles.textsFeatured : styles.textsRow}>
        <NativeText numberOfLines={2} style={featured ? styles.titleFeatured : styles.titleRow}>
          {plan.title}
        </NativeText>
        <NativeText numberOfLines={1} style={featured ? styles.detailFeatured : styles.detailRow}>
          {byline}
        </NativeText>
      </View>
      {featured ? null : (
        <View style={styles.pill}>
          <NativeText style={styles.pillText}>{days}</NativeText>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  savedBox: { flex: 1, minHeight: SAVED_HEIGHT },
  saved: {
    flex: 1,
    minHeight: SAVED_HEIGHT,
    overflow: "hidden",
    justifyContent: "flex-end",
    borderRadius: radius.lg,
    backgroundColor: colors.text,
  },
  scrimSaved: { position: "absolute", left: 0, right: 0, bottom: 0, top: "38%" },
  textsSaved: { paddingHorizontal: spacing.md2, paddingBottom: spacing.sm2 + spacing.xxs2 },
  titleSaved: { ...typography.monthTitle, fontSize: 16, lineHeight: 18, color: colors.white },
  detailSaved: {
    ...typography.captionSmall,
    color: colors.white,
    opacity: 0.92,
    marginTop: spacing.xxs,
  },
  heart: {
    position: "absolute",
    top: spacing.sm2,
    right: spacing.sm2,
    width: HEART,
    height: HEART,
    borderRadius: HEART / 2,
    backgroundColor: colors.white,
    alignItems: "center",
    justifyContent: "center",
  },
  card: { overflow: "hidden", justifyContent: "flex-end", backgroundColor: colors.text },
  featured: { minHeight: FEATURED_HEIGHT, borderRadius: radius.chip },
  row: { minHeight: layout.tripHero, borderRadius: radius.lg },
  scrimFeatured: { position: "absolute", left: 0, right: 0, bottom: 0, top: "30%" },
  scrimRow: { position: "absolute", left: 0, right: 0, bottom: 0, top: "39%" },
  textsFeatured: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xl,
    paddingBottom: spacing.md2,
  },
  textsRow: {
    paddingHorizontal: spacing.md2,
    paddingTop: spacing.xl,
    paddingBottom: spacing.sm2 + spacing.xxs,
  },
  titleFeatured: { ...typography.heading, color: colors.white },
  titleRow: { ...typography.headline, color: colors.white },
  detailFeatured: { ...typography.caption, color: colors.white, marginTop: spacing.xs },
  detailRow: {
    ...typography.captionSmall,
    color: colors.white,
    opacity: 0.92,
    marginTop: spacing.xxs,
  },
  pill: {
    position: "absolute",
    top: spacing.sm2,
    right: spacing.sm2,
    borderRadius: radius.sm,
    backgroundColor: colors.white,
    paddingHorizontal: spacing.sm2,
    paddingVertical: spacing.xs,
  },
  pillText: { ...typography.captionStrong, color: colors.text },
  tile: { gap: spacing.xxs },
  tileFlex: { flex: 1 },
  tileCover: {
    minHeight: TILE_HEIGHT,
    borderRadius: radius.md,
    overflow: "hidden",
    marginBottom: spacing.xs2,
  },
  tileTitle: { ...typography.bodyStrong, color: colors.text },
  tileByline: { ...typography.caption, color: colors.textSecondary },
});
