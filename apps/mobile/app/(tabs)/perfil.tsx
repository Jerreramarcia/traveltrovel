import { colors, spacing, Text } from "@app/ui";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";

export default function ProfileScreen() {
  const { t } = useTranslation();
  return (
    <View style={styles.screen}>
      <Text variant="heading">{t("tabs.profile")}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: spacing.xl, backgroundColor: colors.background },
});
