import {
  Button,
  colors,
  coverGradientEmpty,
  coverGradientPoints,
  spacing,
  typography,
} from "@app/ui";
import { LinearGradient } from "expo-linear-gradient";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";

// Ilustración del boceto 40: círculo de 200 con el degradado de las portadas.
const ILLUSTRATION = 200;
const TEXT_MAX_WIDTH = 290;

/** Mis viajes la primera vez: sin viajes. */
export function TripsEmptyState({ onAdd }: { onAdd: () => void }) {
  const { t } = useTranslation();
  return (
    <View style={styles.box}>
      <LinearGradient
        colors={coverGradientEmpty}
        start={coverGradientPoints.start}
        end={coverGradientPoints.end}
        style={styles.illustration}
      />
      <NativeText accessibilityRole="header" style={styles.title}>
        {t("viajes.empty.title")}
      </NativeText>
      <NativeText style={styles.body}>{t("viajes.empty.body")}</NativeText>
      <View style={styles.action}>
        <Button label={t("viajes.empty.add")} onPress={onAdd} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: "center", marginTop: spacing.xl + spacing.md },
  illustration: {
    width: ILLUSTRATION,
    height: ILLUSTRATION,
    borderRadius: ILLUSTRATION / 2,
    marginBottom: spacing.lg4,
  },
  title: {
    ...typography.heading,
    color: colors.text,
    textAlign: "center",
    marginBottom: spacing.sm,
  },
  body: {
    ...typography.bodyText,
    color: colors.textSecondary,
    textAlign: "center",
    maxWidth: TEXT_MAX_WIDTH,
    marginBottom: spacing.lg4,
  },
  action: { alignSelf: "stretch" },
});
