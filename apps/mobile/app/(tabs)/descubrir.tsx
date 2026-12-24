import { borderWidth, colors, controlHeight, Icon, iconSize, spacing, typography } from "@app/ui";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { useSession } from "../../src/features/identidad";
import { NotificationBell } from "../../src/features/notificaciones";
import { useProfile } from "../../src/features/perfil";
import { DiscoverScreen } from "../../src/features/planes";

/**
 * Descubrir: la cabecera del boceto (marca, campana y tu inicial) sobre los planes. Sin cuenta no
 * hay campana ni inicial: solo la marca.
 */
export default function DiscoverRoute() {
  return <DiscoverScreen header={<Header />} />;
}

function Header() {
  const { t } = useTranslation();
  const { status } = useSession();
  const profile = useProfile();
  const initial = profile.data?.name.trim().charAt(0).toUpperCase() ?? "";
  return (
    <View style={styles.header}>
      <View style={styles.brand}>
        <View style={styles.mark}>
          <Icon name="map-pin" size={iconSize.action} color={colors.white} />
        </View>
        <NativeText accessibilityRole="header" style={styles.brandName}>
          {t("tabs.brand")}
        </NativeText>
      </View>
      {status === "signedIn" ? (
        <View style={styles.actions}>
          <NotificationBell />
          {initial === "" ? null : (
            <View
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={styles.avatar}
            >
              <NativeText style={styles.initial}>{initial}</NativeText>
            </View>
          )}
        </View>
      ) : null}
    </View>
  );
}

// Marca (28) y avatar (40) de la cabecera del boceto.
const MARK = 28;
const AVATAR = controlHeight.compact;

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.md2,
  },
  brand: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  mark: {
    width: MARK,
    minHeight: MARK,
    borderRadius: MARK / 2,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  brandName: { ...typography.stat, color: colors.text },
  actions: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  avatar: {
    width: AVATAR,
    minHeight: AVATAR,
    borderRadius: AVATAR / 2,
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderWidth: borderWidth.thin,
    alignItems: "center",
    justifyContent: "center",
  },
  initial: { ...typography.label, color: colors.text },
});
