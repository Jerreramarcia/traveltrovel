import { colors, radius, spacing, typography } from "@app/ui";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { TextAction } from "./AuthScreen";

/** Aviso de una consulta que falló dentro de una pantalla, con «Reintentar». */
export function QueryErrorCard({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <View style={styles.card}>
      <NativeText accessibilityRole="alert" style={styles.text}>
        {message}
      </NativeText>
      <TextAction size="small" label={t("state.retry")} onPress={onRetry} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.xs,
    alignItems: "flex-start",
    backgroundColor: colors.white,
    borderRadius: radius.sm,
    padding: spacing.md,
  },
  text: { ...typography.caption, color: colors.textSecondary },
});
