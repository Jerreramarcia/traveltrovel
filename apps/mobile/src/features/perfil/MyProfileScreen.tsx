import { Button, colors, fonts, radius, spacing, Text } from "@app/ui";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import type { Profile } from "./api";
import { WithProfile } from "./ui";

/** Pestaña Perfil con sesión. El panel del creador y los planes comprados llegan en otras fases. */
export function MyProfileScreen() {
  return <WithProfile>{(profile) => <Content profile={profile} />}</WithProfile>;
}

function Content({ profile }: { profile: Profile }) {
  const { t } = useTranslation();
  const router = useRouter();
  const place =
    profile.city === null ? `@${profile.username}` : `@${profile.username} · ${profile.city}`;
  return (
    <View style={styles.box}>
      <View style={styles.header}>
        <View accessibilityLabel={t("profile.avatarLabel")} style={styles.avatar}>
          <NativeText style={styles.initial}>{profile.name.charAt(0).toUpperCase()}</NativeText>
        </View>
        <View style={styles.headerText}>
          <Text variant="heading">{profile.name}</Text>
          <Text variant="secondary">{place}</Text>
        </View>
      </View>
      <View>
        <Text variant="secondary">{t("profile.about")}</Text>
        <Text>{profile.bio ?? t("profile.noBio")}</Text>
      </View>
      <View style={styles.counters}>
        {(["plans", "travelers", "trips"] as const).map((key) => (
          <View key={key} style={styles.counter}>
            <NativeText style={styles.count}>0</NativeText>
            <Text variant="secondary">{t(`profile.${key}`)}</Text>
          </View>
        ))}
      </View>
      <Button
        label={t("profile.edit")}
        onPress={() => {
          router.push("/ajustes/editar-perfil");
        }}
      />
      <Button
        label={t("profile.settings")}
        variant="secondary"
        onPress={() => {
          router.push("/ajustes");
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: spacing.lg },
  header: { flexDirection: "row", alignItems: "center", gap: spacing.lg },
  headerText: { flex: 1 },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: radius.lg * 2,
    backgroundColor: colors.accentLight,
    alignItems: "center",
    justifyContent: "center",
  },
  initial: { fontFamily: fonts.heading, fontSize: 28, color: colors.accent },
  counters: { flexDirection: "row", justifyContent: "space-between" },
  counter: { alignItems: "center", flex: 1 },
  count: { fontFamily: fonts.heading, fontSize: 22, color: colors.text },
});
