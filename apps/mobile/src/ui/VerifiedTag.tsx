import { colors, hitSlopTo44, radius, spacing, typography } from "@app/ui";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";

// Alto de la etiqueta (boceto Buscar): 4 + 16 + 4. La zona táctil se amplía a 44.
const TAG_HEIGHT = 24;
const SLOP = hitSlopTo44(TAG_HEIGHT);

/** La nota con un decimal y coma: 4,86 es «4,9» (la API la da sin redondear). */
export function formatRating(average: number): string {
  return average.toFixed(1).replace(".", ",");
}

/**
 * La etiqueta «Plan probado» (bocetos Buscar y Plan): verde claro con letra verde. Con `onPress`
 * es un botón que abre «Qué significa "Plan probado"»; sin él, solo texto. Vive en src/ui porque la
 * pintan las tarjetas y la ficha de `planes` (que no puede importar `comunidad`) y `comunidad`.
 */
export function VerifiedTag({ onPress }: { onPress?: () => void }) {
  const { t } = useTranslation();
  const text = <NativeText style={styles.label}>{t("comunidad.verified.tag")}</NativeText>;
  if (onPress === undefined) return <View style={styles.tag}>{text}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("comunidad.verified.open")}
      hitSlop={{ top: SLOP, bottom: SLOP, left: SLOP, right: SLOP }}
      onPress={onPress}
      style={styles.tag}
    >
      {text}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tag: {
    alignSelf: "flex-start",
    minHeight: TAG_HEIGHT,
    justifyContent: "center",
    backgroundColor: colors.accentLight,
    borderRadius: radius.sm,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm2,
  },
  label: { ...typography.captionTinyStrong, color: colors.accent },
});
