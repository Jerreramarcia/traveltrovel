import {
  borderWidth,
  Button,
  colors,
  controlHeight,
  Icon,
  iconSize,
  radius,
  spacing,
  Text,
  typography,
  useTabBarClearance,
} from "@app/ui";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, StyleSheet, Text as NativeText, View } from "react-native";
import type { Profile } from "./api";
import { useProfile } from "./useProfile";

/**
 * Pestaña Perfil con sesión. El panel del creador, los planes comprados y las listas de planes,
 * viajes y guardados llegan en otras fases.
 */
export function MyProfileScreen() {
  const { t } = useTranslation();
  const query = useProfile();
  if (query.data !== undefined) return <Content profile={query.data} />;
  if (query.isError) {
    return (
      <View style={styles.status}>
        <Text variant="secondary">{t("settings.loadError")}</Text>
        <Button
          label={t("settings.retry")}
          variant="secondary"
          onPress={() => {
            void query.refetch();
          }}
        />
      </View>
    );
  }
  return <Text variant="secondary">{t("settings.loading")}</Text>;
}

function Content({ profile }: { profile: Profile }) {
  const { t } = useTranslation();
  const router = useRouter();
  const clearance = useTabBarClearance();
  const place =
    profile.city === null ? `@${profile.username}` : `@${profile.username} · ${profile.city}`;
  return (
    <ScrollView
      style={styles.flex}
      testID="profile-scroll"
      contentContainerStyle={{ paddingBottom: clearance }}
    >
      <View style={styles.top}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("profile.settings")}
          onPress={() => {
            router.push("/ajustes");
          }}
          style={styles.gear}
        >
          <Icon name="settings" size={iconSize.back} color={colors.text} />
        </Pressable>
      </View>
      <View style={styles.header}>
        <View accessibilityLabel={t("profile.avatarLabel")} style={styles.avatar}>
          <NativeText style={styles.initial}>{profile.name.charAt(0).toUpperCase()}</NativeText>
        </View>
        <View style={styles.headerText}>
          <NativeText accessibilityRole="header" numberOfLines={2} style={styles.name}>
            {profile.name}
          </NativeText>
          <NativeText numberOfLines={1} style={styles.place}>
            {place}
          </NativeText>
        </View>
      </View>
      <NativeText style={styles.bio}>{profile.bio ?? t("profile.noBio")}</NativeText>
      <View style={styles.counters}>
        {(["plans", "travelers", "trips"] as const).map((key) => (
          <View key={key} style={styles.counter}>
            <NativeText style={styles.count}>0</NativeText>
            <NativeText style={styles.countLabel}>{t(`profile.${key}`)}</NativeText>
          </View>
        ))}
      </View>
      <Button
        label={t("profile.edit")}
        variant="secondary"
        onPress={() => {
          router.push("/ajustes/editar-perfil");
        }}
      />
    </ScrollView>
  );
}

// Avatar de los bocetos: 72 con la inicial a 34.
const AVATAR = 72;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  status: { gap: spacing.md },
  top: { alignItems: "flex-end", marginBottom: spacing.xs },
  gear: {
    width: controlHeight.min,
    minHeight: controlHeight.min,
    borderRadius: controlHeight.min / 2,
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderWidth: borderWidth.thin,
    alignItems: "center",
    justifyContent: "center",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md2,
    marginBottom: spacing.md,
  },
  headerText: { flex: 1 },
  avatar: {
    width: AVATAR,
    height: AVATAR,
    borderRadius: AVATAR / 2,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  initial: { ...typography.avatarInitial, color: colors.white },
  name: { ...typography.heading, color: colors.text },
  place: { ...typography.caption, color: colors.textSecondary },
  bio: { ...typography.secondary, color: colors.textBody, marginBottom: spacing.md },
  counters: { flexDirection: "row", gap: spacing.sm, marginBottom: spacing.md },
  counter: {
    flex: 1,
    backgroundColor: colors.white,
    borderRadius: radius.sm,
    paddingVertical: spacing.sm2,
    paddingHorizontal: spacing.md,
  },
  count: { ...typography.stat, color: colors.text },
  countLabel: { ...typography.captionSmall, color: colors.textSecondary },
});
