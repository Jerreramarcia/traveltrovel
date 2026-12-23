import { colors, Icon, iconSize, radius, spacing, typography } from "@app/ui";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText } from "react-native";

/** Entrada a las fotos del viaje desde el Plan (la ruta la pasa a `ItineraryScreen`). */
export function PhotosEntry({ tripId }: { tripId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("medios.entry")}
      onPress={() => {
        router.push(`/viajes/${tripId}/fotos`);
      }}
      style={styles.row}
    >
      <Icon name="image" size={iconSize.row} color={colors.accent} />
      <NativeText style={styles.text}>{t("medios.entry")}</NativeText>
      <Icon name="chevron-right" size={iconSize.text} color={colors.textSecondary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: 52,
    paddingHorizontal: spacing.md2,
    borderRadius: radius.sm,
    backgroundColor: colors.white,
  },
  text: { ...typography.rowTitle, color: colors.text, flex: 1 },
});
