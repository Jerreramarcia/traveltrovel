import { Button } from "@app/ui";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useSession } from "../identidad";
import { LANGUAGE_NAMES } from "./languages";
import { SectionTitle, SettingsRow, SubScreen } from "./ui";
import { useProfile } from "./useProfile";

/** Ajustes. «Cobros y datos fiscales» y «Centro de ayuda» llegan en fases futuras. */
export function SettingsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const session = useSession();
  const profile = useProfile().data;
  const go = (path: string) => () => {
    router.push(path);
  };
  return (
    <SubScreen title={t("settings.title")}>
      <SectionTitle>{t("settings.accountSection")}</SectionTitle>
      <SettingsRow label={t("settings.editProfile")} onPress={go("/ajustes/editar-perfil")} />
      <SettingsRow
        label={t("settings.emailPassword")}
        value={profile?.email}
        onPress={go("/ajustes/correo-clave")}
      />
      <SettingsRow label={t("settings.connected")} onPress={go("/ajustes/cuentas")} />
      <SectionTitle>{t("settings.preferencesSection")}</SectionTitle>
      <SettingsRow
        label={t("settings.language")}
        value={profile === undefined ? undefined : LANGUAGE_NAMES[profile.language]}
        onPress={go("/ajustes/idioma")}
      />
      <SettingsRow
        label={t("settings.currency")}
        value={profile?.currency}
        onPress={go("/ajustes/moneda")}
      />
      <SettingsRow label={t("settings.notifications")} onPress={go("/ajustes/notificaciones")} />
      <SectionTitle>{t("settings.privacySection")}</SectionTitle>
      <SettingsRow label={t("settings.privacy")} onPress={go("/ajustes/privacidad")} />
      <SectionTitle>{t("settings.legalSection")}</SectionTitle>
      <SettingsRow label={t("settings.legal")} onPress={go("/ajustes/legal")} />
      <Button
        label={t("settings.signOut")}
        variant="secondary"
        onPress={() => {
          void session.signOut();
        }}
      />
    </SubScreen>
  );
}
