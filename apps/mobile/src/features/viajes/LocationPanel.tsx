import { Button, colors, fonts, radius, spacing } from "@app/ui";
import { useTranslation } from "react-i18next";
import { Linking, StyleSheet, Text as NativeText, View } from "react-native";
import { TextAction } from "../identidad";

/**
 * Permiso de ubicación. «Explicación»: antes de pedirlo, para qué se usa y que no se guarda.
 * «Denegado»: se puede seguir sin ella o activarla en los ajustes del móvil. `purpose` elige los
 * textos: centrar el mapa (por defecto) o calcular los traslados de «Hoy».
 */
export function LocationPanel({
  kind,
  purpose = "map",
  onAllow,
  onDismiss,
}: {
  kind: "explain" | "denied";
  purpose?: "map" | "today";
  onAllow: () => void;
  onDismiss: () => void;
}) {
  const { t } = useTranslation();
  // Los textos de «Hoy» sustituyen a los del mapa; el resto es común.
  const today = purpose === "today";
  const text = {
    explainTitle: today
      ? t("viajes.location.today.explainTitle")
      : t("viajes.location.explainTitle"),
    explainBody: today ? t("viajes.location.today.explainBody") : t("viajes.location.explainBody"),
    deniedTitle: today ? t("viajes.location.today.deniedTitle") : t("viajes.location.deniedTitle"),
    deniedBody: today ? t("viajes.location.today.deniedBody") : t("viajes.location.deniedBody"),
    howToEnable: today ? t("viajes.location.today.howToEnable") : t("viajes.location.howToEnable"),
  };
  return (
    <View style={styles.panel}>
      <NativeText style={styles.title}>
        {kind === "explain" ? text.explainTitle : text.deniedTitle}
      </NativeText>
      <NativeText style={styles.body}>
        {kind === "explain" ? text.explainBody : text.deniedBody}
      </NativeText>
      {kind === "explain" ? (
        <>
          <Button label={t("viajes.location.allow")} onPress={onAllow} />
          <TextAction label={t("viajes.location.notNow")} onPress={onDismiss} />
        </>
      ) : (
        <>
          <Button label={t("viajes.location.continueWithout")} onPress={onDismiss} />
          <TextAction
            label={text.howToEnable}
            onPress={() => {
              void Linking.openSettings();
            }}
          />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: "#FFFFFF",
  },
  title: { fontFamily: fonts.body, fontSize: 16, fontWeight: "700", color: colors.text },
  body: { fontFamily: fonts.body, fontSize: 14, color: colors.textSecondary },
});
