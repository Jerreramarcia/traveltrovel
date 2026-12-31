import { Button, colors, LargeTitle, spacing, Text, useTabBarClearance } from "@app/ui";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { useSession } from "../../src/features/identidad";
import { MyProfileScreen } from "../../src/features/perfil";
import { useIsReviewer } from "../../src/features/planes";

export default function ProfileScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { status } = useSession();
  const clearance = useTabBarClearance();
  const reviewer = useIsReviewer();
  return (
    <View style={styles.screen}>
      {status === "signedOut" ? (
        <View testID="signed-out" style={[styles.signedOut, { paddingBottom: clearance }]}>
          <LargeTitle title={t("tabs.profile")} />
          <Text variant="secondary">{t("auth.profile.signedOutBody")}</Text>
          <Button
            label={t("auth.profile.signIn")}
            onPress={() => {
              router.push("/entrar");
            }}
          />
        </View>
      ) : null}
      {status === "signedIn" ? (
        <MyProfileScreen
          {...(reviewer
            ? {
                onReview: () => {
                  router.push("/revision");
                },
                onModerate: () => {
                  router.push("/revision/denuncias");
                },
              }
            : {})}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // El mismo gap que `screen` daba a estos elementos antes de agruparlos.
  signedOut: { gap: spacing.lg },
  screen: {
    flex: 1,
    paddingHorizontal: spacing.lg3,
    paddingTop: spacing.lg3,
    gap: spacing.lg,
    backgroundColor: colors.background,
  },
});
