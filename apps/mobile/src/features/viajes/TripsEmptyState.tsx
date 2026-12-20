import { Button, spacing, Text } from "@app/ui";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";

/** Mis viajes la primera vez: sin viajes. */
export function TripsEmptyState({ onAdd }: { onAdd: () => void }) {
  const { t } = useTranslation();
  return (
    <View style={styles.box}>
      <Text variant="heading">{t("viajes.empty.title")}</Text>
      <Text variant="secondary">{t("viajes.empty.body")}</Text>
      <Button label={t("viajes.empty.add")} onPress={onAdd} />
    </View>
  );
}

const styles = StyleSheet.create({ box: { gap: spacing.md, paddingVertical: spacing.xl } });
