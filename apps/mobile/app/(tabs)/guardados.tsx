import { colors, StateView } from "@app/ui";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";

export default function SavedScreen() {
  const { t } = useTranslation();
  return (
    <View style={styles.screen}>
      <StateView icon="bookmark" title={t("tabs.soonTitle")} body={t("tabs.savedSoon")} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
});
