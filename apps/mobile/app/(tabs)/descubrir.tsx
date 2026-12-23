import {
  borderWidth,
  colors,
  controlHeight,
  Icon,
  iconSize,
  spacing,
  StateView,
  typography,
  useTabBarClearance,
} from "@app/ui";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { NotificationBell } from "../../src/features/notificaciones";
import { useProfile } from "../../src/features/perfil";

/** Descubrir: la cabecera del boceto (marca, campana y tu inicial) sobre el «Muy pronto». */
export default function DiscoverScreen() {
  const { t } = useTranslation();
  const clearance = useTabBarClearance();
  const profile = useProfile();
  const initial = profile.data?.name.trim().charAt(0).toUpperCase() ?? "";
  return (
    <View style={[styles.screen, { paddingBottom: clearance }]}>
      <View style={styles.header}>
        <View style={styles.brand}>
          <View style={styles.mark}>
            <Icon name="map-pin" size={iconSize.action} color={colors.white} />
          </View>
          <NativeText accessibilityRole="header" style={styles.brandName}>
            {t("tabs.brand")}
          </NativeText>
        </View>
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
      </View>
      <StateView icon="compass" title={t("tabs.soonTitle")} body={t("tabs.discoverSoon")} />
    </View>
  );
}

// Marca (28) y avatar (40) de la cabecera del boceto.
const MARK = 28;
const AVATAR = controlHeight.compact;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg3,
    paddingTop: spacing.lg3,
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
