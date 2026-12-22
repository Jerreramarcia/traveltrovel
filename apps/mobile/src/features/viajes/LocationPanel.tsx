import { Button, colors, Icon, iconSize, radius, spacing, typography } from "@app/ui";
import { useTranslation } from "react-i18next";
import { Linking, StyleSheet, Text as NativeText, View } from "react-native";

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
  const denied = kind === "denied";
  return (
    <View style={styles.panel}>
      <View style={styles.head}>
        <View style={[styles.tile, denied && styles.tileDenied]}>
          <Icon
            name="map-pin"
            size={iconSize.back}
            color={denied ? colors.warning : colors.accent}
          />
        </View>
        <NativeText style={styles.title}>
          {denied ? text.deniedTitle : text.explainTitle}
        </NativeText>
      </View>
      <NativeText style={styles.body}>{denied ? text.deniedBody : text.explainBody}</NativeText>
      {denied ? (
        <>
          <Button label={t("viajes.location.continueWithout")} onPress={onDismiss} />
          <Button
            label={text.howToEnable}
            variant="secondary"
            onPress={() => {
              void Linking.openSettings();
            }}
          />
        </>
      ) : (
        <>
          <Button label={t("viajes.location.allow")} onPress={onAllow} />
          <Button label={t("viajes.location.notNow")} variant="secondary" onPress={onDismiss} />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    gap: spacing.md,
    padding: spacing.md2,
    borderRadius: radius.sm,
    backgroundColor: colors.white,
  },
  head: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  tile: {
    width: spacing.xl + spacing.md,
    height: spacing.xl + spacing.md,
    borderRadius: spacing.sm2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.accentLight,
  },
  tileDenied: { backgroundColor: colors.warningLight },
  title: { ...typography.optionTitle, flex: 1, color: colors.text },
  body: { ...typography.bodySmall, color: colors.textBody },
});
