import { Button, colors, radius, spacing, typography } from "@app/ui";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { authErrorKey, useSession } from "../identidad";
import { Checkbox, FieldError } from "../../ui";
import type { Profile } from "./api";
import { SubScreen, WithProfile } from "./ui";
import { useSaveProfile } from "./useProfile";

type Privacy = Profile["preferences"]["privacy"];
type Key = "publicProfile" | "findableByEmail" | "stripPhotoLocation";

/**
 * Privacidad. «Mostrar mis viajes personales» y la nota de reservas y documentos del boceto
 * llegan con esas piezas (otras fases). «Creadores ocultos» (fase 6b) abre a quién he dejado de ver.
 */
export function PrivacyScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const frame = {
    title: t("privacyScreen.title"),
    label: t("settings.title"),
    titleSize: "largeTitle",
    gap: spacing.sm2,
  } as const;
  return (
    <WithProfile {...frame}>
      {(profile) => (
        <SubScreen {...frame}>
          <Toggles initial={profile.preferences.privacy} />
          <Button
            label={t("privacyScreen.hiddenCreators")}
            variant="secondary"
            icon="users"
            onPress={() => {
              router.push("/ajustes/creadores-ocultos");
            }}
          />
          <Button
            label={t("privacyScreen.download")}
            variant="secondary"
            icon="download"
            onPress={() => {
              router.push("/ajustes/descargar-datos");
            }}
          />
          <Button
            label={t("privacyScreen.delete")}
            variant="danger"
            icon="trash"
            onPress={() => {
              router.push("/ajustes/eliminar-cuenta");
            }}
          />
          <NativeText style={styles.hint}>{t("privacyScreen.deleteHint")}</NativeText>
        </SubScreen>
      )}
    </WithProfile>
  );
}

/**
 * Cada casilla se guarda al momento (PATCH parcial); si falla, vuelve a su valor. Cambiar «Perfil
 * público» cambia lo que enseñan mi página de creador y mis listas (al apagarlo, la API pasa las
 * públicas a «Solo yo»): se vuelven a pedir. Por prefijo literal: `perfil` no importa `guardados`
 * ni `comunidad`, que importan `perfil`.
 */
function Toggles({ initial }: { initial: Privacy }) {
  const { t } = useTranslation();
  const save = useSaveProfile();
  const queryClient = useQueryClient();
  const { session } = useSession();
  const owner = session?.user.id;
  const [values, setValues] = useState<Privacy>(initial);
  const [error, setError] = useState<string | null>(null);

  const change = (key: Key) => (checked: boolean) => {
    setError(null);
    setValues((previous) => ({ ...previous, [key]: checked }));
    void save({ preferences: { privacy: { [key]: checked } } }).then((result) => {
      if (result.ok) {
        if (key === "publicProfile" && owner !== undefined) {
          void queryClient.invalidateQueries({ queryKey: ["guardados", owner] });
          void queryClient.invalidateQueries({ queryKey: ["comunidad", owner] });
        }
        return;
      }
      setValues((previous) => ({ ...previous, [key]: !checked }));
      setError(t(authErrorKey(result)));
    });
  };

  return (
    <View style={styles.panel}>
      <Checkbox
        panel
        label={t("privacyScreen.publicProfile")}
        description={t("privacyScreen.publicProfileHint")}
        checked={values.publicProfile}
        onChange={change("publicProfile")}
      />
      <Checkbox
        panel
        label={t("privacyScreen.findableByEmail")}
        checked={values.findableByEmail}
        onChange={change("findableByEmail")}
      />
      <Checkbox
        panel
        label={t("privacyScreen.stripPhotoLocation")}
        description={t("privacyScreen.stripPhotoLocationHint")}
        checked={values.stripPhotoLocation}
        onChange={change("stripPhotoLocation")}
      />
      {error !== null ? <FieldError message={error} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    backgroundColor: colors.white,
    borderRadius: radius.sm,
    padding: spacing.sm,
    paddingBottom: spacing.lg2,
    gap: spacing.sm2,
  },
  hint: { ...typography.captionSmall, color: colors.textSecondary },
});
