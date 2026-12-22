import { colors, StateView, useTabBarClearance } from "@app/ui";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";

export default function SavedScreen() {
  const { t } = useTranslation();
  const clearance = useTabBarClearance();
  return (
    <View style={[styles.screen, { paddingBottom: clearance }]}>
      <StateView icon="bookmark" title={t("tabs.soonTitle")} body={t("tabs.savedSoon")} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
});
