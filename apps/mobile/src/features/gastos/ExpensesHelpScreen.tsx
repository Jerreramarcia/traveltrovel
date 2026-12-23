import { colors, radius, spacing, typography } from "@app/ui";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { AuthScreen } from "../../ui";
import { useGoBack } from "../../navigation/useGoBack";

const ITEMS = ["add", "settle", "export"] as const;

/**
 * «Gastos y saldos» (boceto 128): cómo se añade un gasto, se liquida una deuda y se exporta. El
 * botón «Escribir a soporte» del boceto es de la fase de soporte y no se pinta.
 */
export function ExpensesHelpScreen() {
  const { t } = useTranslation();
  const goBack = useGoBack("/mis-viajes");
  return (
    <AuthScreen
      label={t("gastos.help.title")}
      title={t("gastos.help.title")}
      onBack={goBack}
      gap={spacing.md}
    >
      <View style={styles.card}>
        {ITEMS.map((item, index) => (
          <View key={item} style={[styles.item, index < ITEMS.length - 1 && styles.separator]}>
            <NativeText style={styles.itemTitle}>{t(`gastos.help.${item}Title`)}</NativeText>
            <NativeText style={styles.itemBody}>{t(`gastos.help.${item}Body`)}</NativeText>
          </View>
        ))}
      </View>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  card: {
    paddingHorizontal: spacing.md,
    borderRadius: radius.chip,
    backgroundColor: colors.white,
  },
  item: { gap: spacing.xs, paddingVertical: spacing.md, paddingHorizontal: spacing.xs },
  separator: { borderBottomWidth: 1, borderBottomColor: colors.border },
  itemTitle: { ...typography.rowTitle, color: colors.text },
  itemBody: { ...typography.bodySmall, color: colors.textBody },
});
