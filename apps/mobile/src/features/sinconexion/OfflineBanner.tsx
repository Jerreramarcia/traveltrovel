import { colors, fonts, Icon, iconSize, radius, spacing, typography } from "@app/ui";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { useIsOnline } from "./network";

/**
 * Aviso sin red (boceto SinConexion): «Sin conexión. Te enseñamos lo que tienes guardado en el
 * móvil.», en ocre, bajo la fila de volver. Con red no pinta nada.
 */
export function OfflineBanner() {
  const { t } = useTranslation();
  const online = useIsOnline();
  if (online) return null;
  return (
    <View style={styles.banner}>
      <Icon name="alert-triangle" size={iconSize.row} color={colors.warning} />
      <NativeText accessibilityRole="alert" style={styles.text}>
        <NativeText style={styles.strong}>{t("sinconexion.banner.title")}</NativeText>{" "}
        {t("sinconexion.banner.body")}
      </NativeText>
    </View>
  );
}

/**
 * Motivo de un botón desactivado sin red («Necesita conexión»), debajo de él. Con red no pinta
 * nada.
 */
export function NeedsNetwork() {
  const { t } = useTranslation();
  const online = useIsOnline();
  if (online) return null;
  return <NativeText style={styles.reason}>{t("sinconexion.needsNetwork")}</NativeText>;
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm2,
    borderRadius: radius.sm,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md2,
    marginBottom: spacing.md2,
    backgroundColor: colors.warningLight,
  },
  text: { ...typography.bodySmall, color: colors.warning, flex: 1 },
  strong: { fontFamily: fonts.bodyBold },
  reason: { ...typography.captionSmall, color: colors.textSecondary, textAlign: "center" },
});
