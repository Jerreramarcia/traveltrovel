import { colors, radius, spacing, typography } from "@app/ui";
import { type Href, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { useIsGuest } from "./useIsGuest";
import type { NeedAccountAction } from "./NeedAccountScreen";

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

/** Dirección de «Crea tu cuenta para…» con el plan que se miraba y lo que se quería hacer. */
export const needAccountHref = (planId: string, action: NeedAccountAction): Href =>
  `/necesitas-cuenta?planId=${planId}&accion=${action}` as Href;

/**
 * Acciones que necesitan cuenta (guardar, usar en un viaje): sin sesión llevan a «Crea tu cuenta» y
 * con ella, a `href`. Guardar y usar un plan son de otras tareas: aquí solo se llega a su pantalla.
 */
export function useAccountAction(planId: string) {
  const router = useRouter();
  const guest = useIsGuest();
  return (action: NeedAccountAction, href: Href) => {
    router.push(guest ? needAccountHref(planId, action) : href);
  };
}

const styles = StyleSheet.create({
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
