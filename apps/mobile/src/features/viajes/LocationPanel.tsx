import { Button, colors, fonts, radius, spacing } from "@app/ui";
import { useTranslation } from "react-i18next";
import { Linking, StyleSheet, Text as NativeText, View } from "react-native";
import { TextAction } from "../identidad";

/**
 * Permiso de ubicación del mapa. «Explicación»: antes de pedirlo, para qué se usa y que no se
 * guarda. «Denegado»: se puede seguir sin ella o activarla en los ajustes del móvil.
 */
export function LocationPanel({
  kind,
  onAllow,
  onDismiss,
}: {
  kind: "explain" | "denied";
  onAllow: () => void;
  onDismiss: () => void;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.panel}>
      <NativeText style={styles.title}>
        {t(kind === "explain" ? "viajes.location.explainTitle" : "viajes.location.deniedTitle")}
      </NativeText>
      <NativeText style={styles.body}>
        {t(kind === "explain" ? "viajes.location.explainBody" : "viajes.location.deniedBody")}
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
            label={t("viajes.location.howToEnable")}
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
