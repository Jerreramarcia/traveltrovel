import { colors, StateView, useTabBarClearance } from "@app/ui";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";

export default function DiscoverScreen() {
  const { t } = useTranslation();
  const clearance = useTabBarClearance();
  return (
    <View style={[styles.screen, { paddingBottom: clearance }]}>
      <StateView icon="compass" title={t("tabs.soonTitle")} body={t("tabs.discoverSoon")} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
});
