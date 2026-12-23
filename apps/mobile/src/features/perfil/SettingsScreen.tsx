import { Button, colors, ListRow, ListSection, radius, spacing, typography } from "@app/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { useSession } from "../identidad";
import { LANGUAGE_NAMES } from "./languages";
import { SubScreen } from "./ui";
import { useProfile } from "./useProfile";

/**
 * Ajustes. «Cobros y datos fiscales» y «Centro de ayuda» llegan en fases futuras. Con cambios de
 * gastos sin enviar (`unsentChanges`, de la cola de la ruta), cerrar sesión avisa antes: si se
 * confirma, se pierden.
 */
export function SettingsScreen({ unsentChanges = 0 }: { unsentChanges?: number }) {
  const [confirming, setConfirming] = useState(false);
  const { t } = useTranslation();
  const router = useRouter();
  const session = useSession();
  const profile = useProfile().data;
  const go = (path: string) => () => {
    router.push(path);
  };
  return (
    <SubScreen backFallback="/perfil" title={t("settings.title")} titleSize="largeTitle" gap={0}>
      <ListSection title={t("settings.accountSection")}>
        <ListRow
          icon="user"
          label={t("settings.editProfile")}
          trailing="chevron"
          onPress={go("/ajustes/editar-perfil")}
        />
        <ListRow
          icon="mail"
          label={t("settings.emailPassword")}
          {...(profile === undefined ? {} : { value: profile.email })}
          trailing="chevron"
          onPress={go("/ajustes/correo-clave")}
        />
        <ListRow
          icon="link"
          label={t("settings.connected")}
          trailing="chevron"
          onPress={go("/ajustes/cuentas")}
        />
      </ListSection>
      <ListSection title={t("settings.preferencesSection")}>
        <ListRow
          icon="globe"
          label={t("settings.language")}
          {...(profile === undefined ? {} : { value: LANGUAGE_NAMES[profile.language] })}
          trailing="chevron"
          onPress={go("/ajustes/idioma")}
        />
        <ListRow
          icon="language"
          label={t("settings.currency")}
          {...(profile === undefined ? {} : { value: profile.currency })}
          trailing="chevron"
          onPress={go("/ajustes/moneda")}
        />
        <ListRow
          icon="bell"
          label={t("settings.notifications")}
          trailing="chevron"
          onPress={go("/ajustes/notificaciones")}
        />
      </ListSection>
      <ListSection title={t("settings.privacySection")}>
        <ListRow
          icon="shield"
          label={t("settings.privacy")}
          trailing="chevron"
          onPress={go("/ajustes/privacidad")}
        />
      </ListSection>
      <ListSection title={t("settings.legalSection")}>
        <ListRow
          icon="file"
          label={t("settings.legal")}
          trailing="chevron"
          onPress={go("/ajustes/legal")}
        />
      </ListSection>
      <ListSection>
        <ListRow
          icon="log-out"
          tone="danger"
          label={t("settings.signOut")}
          onPress={() => {
            if (unsentChanges > 0) setConfirming(true);
            else void session.signOut();
          }}
        />
      </ListSection>
      {confirming && unsentChanges > 0 ? (
        <View style={styles.warning}>
          <NativeText accessibilityRole="alert" style={styles.warningText}>
            {t("settings.signOutWarning", { count: unsentChanges })}
          </NativeText>
          <Button
            label={t("settings.signOutAnyway")}
            variant="danger"
            onPress={() => {
              void session.signOut();
            }}
          />
          <Button
            label={t("settings.signOutCancel")}
            variant="secondary"
            onPress={() => {
              setConfirming(false);
            }}
          />
        </View>
      ) : null}
    </SubScreen>
  );
}

const styles = StyleSheet.create({
  warning: {
    gap: spacing.sm2,
    padding: spacing.md2,
    borderRadius: radius.sm,
    backgroundColor: colors.warningLight,
  },
  warningText: { ...typography.bodySmall, color: colors.warning },
});
