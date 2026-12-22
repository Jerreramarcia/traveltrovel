import { Button, colors, LargeTitle, spacing, Text, useTabBarClearance } from "@app/ui";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { useSession } from "../../src/features/identidad";
import { TripsListScreen } from "../../src/features/viajes";

export default function TripsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { status } = useSession();
  const clearance = useTabBarClearance();
  return (
    <View style={styles.screen}>
      {status === "signedOut" ? (
        <View testID="signed-out" style={[styles.signedOut, { paddingBottom: clearance }]}>
          <LargeTitle title={t("viajes.list.title")} />
          <Text variant="secondary">{t("viajes.list.signedOutBody")}</Text>
          <Button
            label={t("viajes.list.signIn")}
            onPress={() => {
              router.push("/entrar");
            }}
          />
        </View>
      ) : null}
      {status === "signedIn" ? <TripsListScreen /> : null}
    </View>
  );
}

// Los márgenes de los bocetos: 20 a los lados y arriba.
const styles = StyleSheet.create({
  screen: {
    flex: 1,
    paddingHorizontal: spacing.lg3,
    paddingTop: spacing.lg3,
    backgroundColor: colors.background,
  },
  signedOut: { gap: spacing.md },
});
