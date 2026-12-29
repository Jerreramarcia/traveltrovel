import {
  Button,
  colors,
  Icon,
  type IconName,
  iconSize,
  radius,
  spacing,
  typography,
} from "@app/ui";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { useGoBack } from "../../../navigation/useGoBack";
import { AuthScreen } from "../../../ui";

const RULES: { key: "own" | "photos" | "prices" | "personal" | "affiliate"; icon: IconName }[] = [
  { key: "own", icon: "compass" },
  { key: "photos", icon: "camera" },
  { key: "prices", icon: "euro" },
  { key: "personal", icon: "shield" },
  { key: "affiliate", icon: "link" },
];

/** «Normas de la comunidad» (boceto Normas). */
export function RulesScreen() {
  const { t } = useTranslation();
  const goBack = useGoBack("/mis-planes");
  return (
    <AuthScreen
      label={t("planes.mine.rules.label")}
      title={t("planes.mine.rules.title")}
      titleSize="largeTitle"
      subtitle={t("planes.mine.rules.subtitle")}
      onBack={goBack}
      gap={spacing.md}
      footer={<Button label={t("planes.mine.rules.ok")} onPress={goBack} />}
    >
      <View style={styles.card}>
        {RULES.map(({ key, icon }) => (
          <View key={key} style={styles.rule}>
            <Icon name={icon} size={iconSize.action} color={colors.accent} />
            <NativeText style={styles.text}>
              <NativeText style={styles.strong}>
                {t(`planes.mine.rules.items.${key}.strong`)}
              </NativeText>
              {t(`planes.mine.rules.items.${key}.rest`)}
            </NativeText>
          </View>
        ))}
      </View>
      <NativeText style={styles.heading}>{t("planes.mine.rules.otherwise")}</NativeText>
      <NativeText style={styles.text}>{t("planes.mine.rules.consequences")}</NativeText>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.white,
    borderRadius: radius.chip,
    padding: spacing.md,
    gap: spacing.md,
  },
  rule: { flexDirection: "row", gap: spacing.md },
  text: { ...typography.bodySmall, color: colors.text, flexShrink: 1 },
  strong: { ...typography.label, color: colors.text },
  heading: { ...typography.labelSmall, color: colors.textSecondary },
});
