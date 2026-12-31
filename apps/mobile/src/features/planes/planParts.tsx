import { colors, Icon, iconSize, radius, spacing, typography } from "@app/ui";
import { type Href, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { useIsGuest } from "./useIsGuest";
import type { NeedAccountAction } from "./NeedAccountScreen";
import type { PlanDay, PlanSummary } from "./api";

const AVATAR = 40;

/** Círculo verde con la inicial del autor del plan. */
export function Avatar({ name, size = AVATAR }: { name: string; size?: number }) {
  return (
    <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }]}>
      <NativeText style={[styles.initial, size < AVATAR && styles.initialSmall]}>
        {name.trim().charAt(0).toUpperCase()}
      </NativeText>
    </View>
  );
}

/** Cuadro de un dato del plan: la cifra o palabra grande y su explicación debajo. */
export function StatTile({ value, label }: { value: string; label: string }) {
  return (
    <View style={styles.stat}>
      <NativeText numberOfLines={1} style={[styles.statValue, value.length > 8 && styles.statLong]}>
        {value}
      </NativeText>
      <NativeText style={styles.statLabel}>{label}</NativeText>
    </View>
  );
}

/** Una línea con su marca: lo que incluye el plan y sus consejos. */
export function Include({ text }: { text: string }) {
  return (
    <View style={styles.include}>
      <Icon name="check" size={iconSize.text} color={colors.accent} />
      <NativeText style={styles.includeText}>{text}</NativeText>
    </View>
  );
}

/** «Para quién es», «Mejor época»…: no se pinta si está vacío. */
export function Fact({ label, text }: { label: string; text: string }) {
  if (text === "") return null;
  return (
    <View style={styles.fact}>
      <NativeText style={styles.factLabel}>{label}</NativeText>
      <NativeText style={styles.factText}>{text}</NativeText>
    </View>
  );
}

/** La excursión de un día: a dónde, cuánto se tarda y por qué. */
export function ExcursionBox({ excursion }: { excursion: NonNullable<PlanDay["excursion"]> }) {
  const { t } = useTranslation();
  return (
    <View style={styles.excursion}>
      <NativeText style={styles.excursionTitle}>
        {t("planes.plan.excursion", { destination: excursion.destination })}
      </NativeText>
      <NativeText style={styles.excursionDetail}>
        {t("planes.plan.excursionDetail", {
          minutes: excursion.minutesOneWay,
          mode: t(`planes.plan.excursionModes.${excursion.mode}`),
        })}
      </NativeText>
      <NativeText style={styles.excursionWhy}>{excursion.why}</NativeText>
    </View>
  );
}

/**
 * Dirección de «Crea tu cuenta para…» con el plan que se miraba, lo que se quería hacer y, si era
 * de una parada (guardar el lugar, añadirla al día), cuál.
 */
export const needAccountHref = (planId: string, action: NeedAccountAction, stopId?: string): Href =>
  `/necesitas-cuenta?planId=${planId}&accion=${action}${stopId === undefined ? "" : `&parada=${stopId}`}` as Href;

/** Denunciar algo del plan: el plan, una de sus fotos o una reseña (con cuenta). */
export const reportHref = (
  planId: string,
  target: "plan" | "plan_media" | "review",
  id: string,
): Href => `/planes/${planId}/denunciar?target=${target}&id=${id}` as Href;

/** El enlace a la página del autor de un plan (`null` en los planes de la app y si se borró la cuenta). */
export type CreatorLink = NonNullable<PlanSummary["author"]["profileLink"]>;

/**
 * La página del autor: `/perfil/<usuario>` si tiene «Perfil público» (la API solo da el
 * `@usuario` entonces) y, si no, `/creadores/<profileId>`.
 */
export const creatorHref = (link: CreatorLink): Href =>
  link.username === null
    ? `/creadores/${link.profileId}`
    : `/perfil/${encodeURIComponent(link.username)}`;

/**
 * Acciones que necesitan cuenta (guardar, usar en un viaje): sin sesión llevan a «Crea tu cuenta» y
 * con ella, a `href`. `stopId` es la parada de la que se pedía (el lugar a guardar), para volver a
 * ella tras entrar.
 */
export function useAccountAction(planId: string) {
  const router = useRouter();
  const guest = useIsGuest();
  return (action: NeedAccountAction, href: Href, stopId?: string) => {
    router.push(guest ? needAccountHref(planId, action, stopId) : href);
  };
}

const styles = StyleSheet.create({
  include: { flexDirection: "row", alignItems: "center", gap: spacing.sm2 },
  includeText: { ...typography.secondary, color: colors.text, flex: 1 },
  fact: {
    backgroundColor: colors.white,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.xxs,
  },
  factLabel: { ...typography.labelSmall, color: colors.accent },
  factText: { ...typography.secondary, color: colors.textBody },
  excursion: {
    backgroundColor: colors.accentLight,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.xxs,
  },
  excursionTitle: { ...typography.label, color: colors.accentDark },
  excursionDetail: { ...typography.captionSmall, color: colors.accentDark },
  excursionWhy: { ...typography.caption, color: colors.textBody },
  avatar: { backgroundColor: colors.accent, alignItems: "center", justifyContent: "center" },
  initial: { ...typography.avatarInitialSmall, fontSize: 18, lineHeight: 22, color: colors.white },
  initialSmall: { fontSize: 13, lineHeight: 17 },
  stat: {
    flex: 1,
    backgroundColor: colors.white,
    borderRadius: radius.sm,
    paddingVertical: spacing.sm2,
    paddingHorizontal: spacing.md,
  },
  statValue: { ...typography.headline, fontSize: 18, lineHeight: 20, color: colors.text },
  // Las palabras largas («Equilibrado») bajan de cuerpo para caber en el cuadro.
  statLong: { fontSize: 15, lineHeight: 20 },
  statLabel: { ...typography.captionTiny, color: colors.textSecondary },
});

/**
 * «6 fotos · 1 vídeo» (`dot`) o «38 fotos y 4 vídeos» (`and`); si falta uno de los dos, solo el
 * otro; sin ninguno, cadena vacía.
 */
export function useCountsText() {
  const { t } = useTranslation();
  return (counts: { photos: number; videos: number }, joiner: "and" | "dot"): string => {
    const photos =
      counts.photos === 0 ? null : t("planes.gallery.photos", { count: counts.photos });
    const videos =
      counts.videos === 0 ? null : t("planes.gallery.videos", { count: counts.videos });
    if (photos !== null && videos !== null)
      return t(`planes.gallery.${joiner}`, { photos, videos });
    return photos ?? videos ?? "";
  };
}
