import { colors, fonts, radius, spacing, Text } from "@app/ui";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText } from "react-native";
import { TripFrame } from "./ui";

/** «Nuevo viaje»: por ahora solo se puede añadir uno propio (planificar y usar planes llegan después). */
export function NewTripScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <TripFrame
      title={t("viajes.new.title")}
      exitLabel={t("viajes.new.back")}
      onExit={() => {
        router.back();
      }}
    >
      <Text variant="secondary">{t("viajes.new.question")}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${t("viajes.new.own")}. ${t("viajes.new.ownBody")}`}
        onPress={() => {
          router.push("/viajes/crear");
        }}
        style={styles.option}
      >
        <NativeText style={styles.optionTitle}>{t("viajes.new.own")}</NativeText>
        <NativeText style={styles.optionBody}>{t("viajes.new.ownBody")}</NativeText>
      </Pressable>
    </TripFrame>
  );
}

const styles = StyleSheet.create({
  option: {
    gap: spacing.xs,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.accent,
    backgroundColor: colors.accentLight,
  },
  optionTitle: { fontFamily: fonts.body, fontSize: 16, fontWeight: "600", color: colors.text },
  optionBody: { fontFamily: fonts.body, fontSize: 14, color: colors.textSecondary },
});
