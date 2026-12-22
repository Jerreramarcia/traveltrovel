import { Button, colors, spacing, Text, useTabBarClearance } from "@app/ui";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { useSession } from "../../src/features/identidad";
import { MyProfileScreen } from "../../src/features/perfil";

export default function ProfileScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { status } = useSession();
  const clearance = useTabBarClearance();
  return (
    <View style={styles.screen}>
      {status === "signedOut" ? (
        <View style={{ gap: spacing.lg, paddingBottom: clearance }}>
          <Text variant="heading">{t("tabs.profile")}</Text>
          <Text variant="secondary">{t("auth.profile.signedOutBody")}</Text>
          <Button
            label={t("auth.profile.signIn")}
            onPress={() => {
              router.push("/entrar");
            }}
          />
        </View>
      ) : null}
      {status === "signedIn" ? <MyProfileScreen /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    paddingHorizontal: spacing.lg3,
    paddingTop: spacing.lg3,
    gap: spacing.lg,
    backgroundColor: colors.background,
  },
});
