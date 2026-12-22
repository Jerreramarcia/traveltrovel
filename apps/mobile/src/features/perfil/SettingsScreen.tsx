import { ListRow, ListSection } from "@app/ui";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useSession } from "../identidad";
import { LANGUAGE_NAMES } from "./languages";
import { SubScreen } from "./ui";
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
            void session.signOut();
          }}
        />
      </ListSection>
    </SubScreen>
  );
}
