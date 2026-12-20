import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Text } from "@app/ui";
import { authErrorKey, Checkbox, FieldError } from "../identidad";
import type { Profile } from "./api";
import { SettingsRow, SubScreen, WithProfile } from "./ui";
import { useSaveProfile } from "./useProfile";

type Privacy = Profile["preferences"]["privacy"];
type Key = "publicProfile" | "findableByEmail" | "stripPhotoLocation";

export function PrivacyScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <SubScreen title={t("privacyScreen.title")}>
      <WithProfile>{(profile) => <Toggles initial={profile.preferences.privacy} />}</WithProfile>
      <SettingsRow
        label={t("privacyScreen.download")}
        onPress={() => {
          router.push("/ajustes/descargar-datos");
        }}
      />
      <SettingsRow
        label={t("privacyScreen.delete")}
        onPress={() => {
          router.push("/ajustes/eliminar-cuenta");
        }}
      />
      <Text variant="secondary">{t("privacyScreen.deleteHint")}</Text>
    </SubScreen>
  );
}

/** Cada casilla se guarda al momento (PATCH parcial); si falla, vuelve a su valor. */
function Toggles({ initial }: { initial: Privacy }) {
  const { t } = useTranslation();
  const save = useSaveProfile();
  const [values, setValues] = useState<Privacy>(initial);
  const [error, setError] = useState<string | null>(null);

  const change = (key: Key) => (checked: boolean) => {
    setError(null);
    setValues((previous) => ({ ...previous, [key]: checked }));
    void save({ preferences: { privacy: { [key]: checked } } }).then((result) => {
      if (result.ok) return;
      setValues((previous) => ({ ...previous, [key]: !checked }));
      setError(t(authErrorKey(result)));
    });
  };

  return (
    <>
      <Checkbox
        label={t("privacyScreen.publicProfile")}
        checked={values.publicProfile}
        onChange={change("publicProfile")}
      >
        {`${t("privacyScreen.publicProfile")}\n${t("privacyScreen.publicProfileHint")}`}
      </Checkbox>
      <Checkbox
        label={t("privacyScreen.findableByEmail")}
        checked={values.findableByEmail}
        onChange={change("findableByEmail")}
      />
      <Checkbox
        label={t("privacyScreen.stripPhotoLocation")}
        checked={values.stripPhotoLocation}
        onChange={change("stripPhotoLocation")}
      >
        {`${t("privacyScreen.stripPhotoLocation")}\n${t("privacyScreen.stripPhotoLocationHint")}`}
      </Checkbox>
      {error !== null ? <FieldError message={error} /> : null}
    </>
  );
}
