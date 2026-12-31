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
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import {
  Image,
  Pressable,
  StyleSheet,
  Text as NativeText,
  type TextStyle,
  View,
} from "react-native";
import { formatRating, VerifiedTag } from "../../ui";
import { type PlanSummary, planMediaUri } from "./api";
import { useSavedThumb } from "./offline";
import { creatorHref } from "./planParts";

export type PlanCardVariant = "featured" | "row" | "tile" | "saved";

export type PlanCardProps = {
  plan: PlanSummary;
  /** `featured`: portada grande de Descubrir; `row`: fila de Buscar; `tile`: ficha de una fila de categoría. */
  variant: PlanCardVariant;
  onPress: () => void;
  /** Ancho de la ficha (solo `tile`; en una fila de dos son la mitad cada una). */
  width?: number;
  /** `saved` (Guardados): el marcador relleno que quita el plan de guardados. */
  onUnsave?: () => void;
  unsaveLabel?: string;
};

// Altura de las portadas de los bocetos: grande de Descubrir (170) y ficha de categoría (120).
const FEATURED_HEIGHT = 170;
const SAVED_HEIGHT = 176;
const MARK = 36;
const TILE_HEIGHT = 120;
const SCRIM_START = { x: 0, y: 0 } as const;
const SCRIM_END = { x: 0, y: 1 } as const;
// Sitio que deja el texto de la fila a la etiqueta «Plan probado» de abajo a la derecha.
const TAG_ROOM = 120;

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

/**
 * Autor, nota y viajeros («Marta R. · 4,9 · 126 viajeros»); la nota, desde la primera reseña, y
 * sin usos no se dicen los viajeros. Con enlace, el nombre lleva a la página del autor; el resto
 * deja pasar el toque a la tarjeta.
 */
// Lo que ya dice el nombre de la tarjeta: el lector de pantalla no lo vuelve a leer.
const UNREAD = {
  accessibilityElementsHidden: true,
  importantForAccessibility: "no-hide-descendants",
} as const;

function Byline({
  name,
  rest,
  onAuthor,
  authorLabel,
  style,
}: {
  name: string;
  rest: string[];
  onAuthor: (() => void) | undefined;
  authorLabel: string;
  style: TextStyle;
}) {
  const tail = rest.map((part) => ` · ${part}`).join("");
  if (onAuthor === undefined) {
    return (
      <NativeText numberOfLines={1} style={[style, styles.passive]}>
        {name + tail}
      </NativeText>
    );
  }
  const { marginTop, ...text } = style;
  const slop = hitSlopTo44(text.lineHeight ?? iconSize.text);
  return (
    <View style={[styles.byline, { marginTop }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={authorLabel}
        hitSlop={{ top: slop, bottom: slop }}
        onPress={onAuthor}
        style={styles.author}
      >
        <NativeText numberOfLines={1} style={text}>
          {name}
        </NativeText>
      </Pressable>
      {tail === "" ? null : (
        // El espacio del principio, duro: si no, la web lo come al partir la línea en dos textos.
        <NativeText {...UNREAD} numberOfLines={1} style={[text, styles.tail, styles.passive]}>
          {tail.replace(/^ /, "\u00a0")}
        </NativeText>
      )}
    </View>
  );
}

/**
 * Tarjeta de un plan en Descubrir, Buscar y Guardados (bocetos Descubrir y Buscar, sin precios):
 * con la nota desde la primera reseña y la etiqueta «Plan probado», que abre su explicación. El
 * autor con página es pulsable. Un botón no puede ir dentro de otro (la web no lo deja y el
 * lector de pantalla no entra): la tarjeta es un botón que lo cubre todo por debajo, y encima van
 * los textos, que dejan pasar el toque, y los botones del autor y de la etiqueta.
 */
export function PlanCard({ plan, variant, onPress, width, onUnsave, unsaveLabel }: PlanCardProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const days = t("planes.card.days", { count: plan.days });
  const rating =
    plan.rating.count >= 1 && plan.rating.average !== null
      ? formatRating(plan.rating.average)
      : null;
  const rest = [
    ...(rating === null ? [] : [rating]),
    ...(plan.uses === 0 ? [] : [t("planes.card.travelers", { count: plan.uses })]),
  ];
  const link = plan.author.profileLink;
  const label = [
    t("planes.card.label", { title: plan.title, days }),
    ...(rating === null ? [] : [t("planes.card.labelRating", { rating })]),
    ...(plan.uses === 0 ? [] : [t("planes.card.travelers", { count: plan.uses })]),
    ...(plan.verified ? [t("comunidad.verified.tag")] : []),
  ].join(", ");
  const card = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={`plan-card-${plan.id}`}
      onPress={onPress}
      style={StyleSheet.absoluteFill}
    />
  );
  const byline = (style: TextStyle) => (
    <Byline
      name={plan.author.name}
      rest={rest}
      onAuthor={
        link === null
          ? undefined
          : () => {
              router.push(creatorHref(link));
            }
      }
      authorLabel={t("planes.card.author", { name: plan.author.name })}
      style={style}
    />
  );
  const tag = plan.verified ? (
    <VerifiedTag
      onPress={() => {
        router.push("/plan-probado");
      }}
    />
  ) : null;
  const title = (style: TextStyle) => (
    <NativeText {...UNREAD} numberOfLines={2} style={[style, styles.passive]}>
      {plan.title}
    </NativeText>
  );
  const scrim = (style: object) => (
    <LinearGradient
      colors={coverScrim}
      start={SCRIM_START}
      end={SCRIM_END}
      style={[style, styles.passive]}
    />
  );

  if (variant === "tile") {
    return (
      <View style={[styles.tile, width === undefined ? styles.tileFlex : { width }]}>
        {card}
        <View {...UNREAD} style={[styles.tileCover, styles.passive]}>
          <Cover plan={plan} />
        </View>
        {title(styles.tileTitle)}
        {byline(styles.tileByline)}
        {tag === null ? null : <View style={styles.tileTag}>{tag}</View>}
      </View>
    );
  }
  if (variant === "saved") {
    return (
      <View style={styles.savedBox}>
        <View style={styles.saved}>
          <View {...UNREAD} style={[StyleSheet.absoluteFill, styles.passive]}>
            <Cover plan={plan} />
          </View>
          {scrim(styles.scrimSaved)}
          {card}
          <View style={[styles.textsSaved, styles.through]}>
            {title(styles.titleSaved)}
            {byline(styles.detailSaved)}
          </View>
          {tag === null ? null : <View style={styles.savedTag}>{tag}</View>}
        </View>
        {onUnsave === undefined ? null : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={unsaveLabel ?? label}
            testID={`plan-unsave-${plan.id}`}
            onPress={onUnsave}
            hitSlop={hitSlopTo44(MARK)}
            style={styles.mark}
          >
            <Icon
              name="bookmark"
              size={iconSize.text}
              color={colors.text}
              fill={colors.text}
              strokeWidth={2}
            />
          </Pressable>
        )}
      </View>
    );
  }
  const featured = variant === "featured";
  return (
    <View style={[styles.card, featured ? styles.featured : styles.row]}>
      <View {...UNREAD} style={[StyleSheet.absoluteFill, styles.passive]}>
        <Cover plan={plan} />
      </View>
      {scrim(featured ? styles.scrimFeatured : styles.scrimRow)}
      {card}
      <View
        style={[
          featured ? styles.textsFeatured : styles.textsRow,
          tag === null ? null : styles.textsTagged,
          styles.through,
        ]}
      >
        {title(featured ? styles.titleFeatured : styles.titleRow)}
        {byline(featured ? styles.detailFeatured : styles.detailRow)}
      </View>
      {featured ? null : (
        <View style={[styles.pill, styles.passive]}>
          <NativeText style={styles.pillText}>{days}</NativeText>
        </View>
      )}
      {tag === null ? null : (
        <View style={featured ? styles.tagFeatured : styles.tagRow}>{tag}</View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  // Lo que deja pasar el toque al botón de la tarjeta, que va debajo.
  passive: { pointerEvents: "none" },
  through: { pointerEvents: "box-none" },
  byline: { flexDirection: "row", alignItems: "center" },
  author: { flexShrink: 1 },
  tail: { flexShrink: 1 },
  textsTagged: { paddingRight: TAG_ROOM },
  tagRow: { position: "absolute", right: spacing.md, bottom: spacing.sm2 },
  tagFeatured: { position: "absolute", right: spacing.lg, bottom: spacing.md2 },
  tileTag: { marginTop: spacing.xxs },
  savedTag: { position: "absolute", top: spacing.sm2, left: spacing.sm2 },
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
  mark: {
    position: "absolute",
    top: spacing.sm2,
    right: spacing.sm2,
    width: MARK,
    height: MARK,
    borderRadius: MARK / 2,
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
