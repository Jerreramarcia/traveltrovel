import {
  Button,
  CircleIconButton,
  colors,
  ListRow,
  ListSection,
  radius,
  spacing,
  typography,
  useTabBarClearance,
} from "@app/ui";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet, Text as NativeText, View } from "react-native";
import type { Profile } from "./api";
import { WithProfile } from "./ui";

/**
 * Pestaña Perfil con sesión. El panel del creador, los planes comprados y las listas de planes,
 * viajes y guardados llegan en otras fases. `onReview` («Revisar planes») y `onModerate` (la
 * bandeja de denuncias) llegan solo a las cuentas revisoras, desde la ruta: `perfil` no importa
 * `planes` ni `comunidad`.
 */
export function MyProfileScreen({
  onReview,
  onModerate,
}: {
  onReview?: () => void;
  onModerate?: () => void;
}) {
  const { t } = useTranslation();
  return (
    <WithProfile title={t("profile.title")} back={false}>
      {(profile) => <Content profile={profile} onReview={onReview} onModerate={onModerate} />}
    </WithProfile>
  );
}

function Content({
  profile,
  onReview,
  onModerate,
}: {
  profile: Profile;
  onReview: (() => void) | undefined;
  onModerate: (() => void) | undefined;
}) {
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
        <CircleIconButton
          icon="settings"
          accessibilityLabel={t("profile.settings")}
          onPress={() => {
            router.push("/ajustes");
          }}
        />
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
      <View style={styles.plans}>
        <ListSection>
          <ListRow
            label={t("profile.createPlan")}
            icon="plus"
            trailing="chevron"
            onPress={() => {
              router.push("/publicar");
            }}
          />
          <ListRow
            label={t("profile.myPlans")}
            icon="list"
            trailing="chevron"
            onPress={() => {
              router.push("/mis-planes");
            }}
          />
          {onReview === undefined ? null : (
            <ListRow
              label={t("profile.review")}
              icon="check"
              trailing="chevron"
              onPress={onReview}
            />
          )}
          {onModerate === undefined ? null : (
            <ListRow
              label={t("profile.moderate")}
              icon="alert-triangle"
              trailing="chevron"
              onPress={onModerate}
            />
          )}
        </ListSection>
      </View>
    </ScrollView>
  );
}

// Avatar de los bocetos: 72 con la inicial a 34.
const AVATAR = 72;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  plans: { marginTop: spacing.md },
  top: { alignItems: "flex-end", marginBottom: spacing.xs },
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
