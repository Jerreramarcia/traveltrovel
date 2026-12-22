import { colors, Icon, iconSize, radius, spacing, typography } from "@app/ui";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { TripScreen } from "./ui";

// Icono en baldosa de los bocetos: 52 con radio 14.
const TILE = 52;

/**
 * «Nuevo viaje»: añadir uno propio o unirse al de otro con el enlace de su invitación (planificar
 * y usar planes llegan después).
 */
export function NewTripScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <TripScreen
      label={t("viajes.new.title")}
      title={t("viajes.new.question")}
      titleSize="largeTitle"
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${t("viajes.new.own")}. ${t("viajes.new.ownBody")}`}
        onPress={() => {
          router.push("/viajes/crear");
        }}
        style={styles.option}
      >
        <View style={styles.tile}>
          <Icon name="suitcase" size={iconSize.back} color={colors.danger} />
        </View>
        <View style={styles.texts}>
          <NativeText style={styles.optionTitle}>{t("viajes.new.own")}</NativeText>
          <NativeText style={styles.optionBody}>{t("viajes.new.ownBody")}</NativeText>
        </View>
        <Icon name="chevron-right" size={iconSize.row} color={colors.textSecondary} />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${t("viajes.new.join")}. ${t("viajes.new.joinBody")}`}
        onPress={() => {
          router.push("/unirme");
        }}
        style={styles.option}
      >
        <View style={[styles.tile, styles.tileJoin]}>
          <Icon name="link" size={iconSize.back} color={colors.accent} />
        </View>
        <View style={styles.texts}>
          <NativeText style={styles.optionTitle}>{t("viajes.new.join")}</NativeText>
          <NativeText style={styles.optionBody}>{t("viajes.new.joinBody")}</NativeText>
        </View>
        <Icon name="chevron-right" size={iconSize.row} color={colors.textSecondary} />
      </Pressable>
    </TripScreen>
  );
}

const styles = StyleSheet.create({
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md2,
    padding: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.white,
  },
  tile: {
    width: TILE,
    minHeight: TILE,
    borderRadius: radius.sm,
    backgroundColor: colors.dangerLight,
    alignItems: "center",
    justifyContent: "center",
  },
  tileJoin: { backgroundColor: colors.accentLight },
  texts: { flex: 1, minWidth: 0, gap: spacing.xxs2 },
  optionTitle: { ...typography.optionTitle, color: colors.text },
  optionBody: { ...typography.caption, color: colors.textSecondary },
});
