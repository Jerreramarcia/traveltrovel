import { Button, spacing } from "@app/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { sessionStore } from "../../lib/session";
import { authErrorKey } from "../identidad";
import { Checkbox, FieldError, TextField } from "../../ui";
import { useGoBack } from "../../navigation/useGoBack";
import { deleteMyAccount } from "./api";
import { InfoList, SubScreen } from "./ui";
import { useForgetProfile } from "./useProfile";

const CONFIRMATION = "ELIMINAR";

/**
 * Eliminar la cuenta. Tras el 204 la identidad ya no existe: se vacía el almacén local SIN
 * llamar a `salir` y se lleva a «Tu cuenta se ha eliminado».
 */
export function DeleteAccountScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const goBack = useGoBack("/ajustes/privacidad");
  const forgetProfile = useForgetProfile();
  const [acknowledged, setAcknowledged] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Exacto y en mayúsculas: «eliminar» no vale.
  const enabled = acknowledged && typed === CONFIRMATION && !busy;

  async function remove() {
    setBusy(true);
    setError(null);
    const result = await deleteMyAccount();
    if (!result.ok) {
      setError(t(authErrorKey(result)));
      setBusy(false);
      return;
    }
    // Primero se navega y la pila queda solo con la despedida: al vaciar la sesión, cualquier
    // pantalla privada que siguiera montada redirigiría a Entrar.
    if (router.canDismiss()) router.dismissAll();
    router.replace("/ajustes/cuenta-eliminada");
    // La cuenta ya no existe: como cerrar sesión, se borra del móvil lo guardado.
    await sessionStore.clear("signOut");
    forgetProfile();
  }

  return (
    <SubScreen
      title={t("deleteAccount.title")}
      label={t("deleteAccount.label")}
      subtitle={t("deleteAccount.subtitle")}
      gap={spacing.md}
      footer={
        <>
          <Button
            label={t("deleteAccount.submit")}
            disabled={!enabled}
            {...(busy ? {} : { disabledReason: t("deleteAccount.needConfirm") })}
            onPress={() => {
              void remove();
            }}
          />
          <Button
            label={t("deleteAccount.cancel")}
            variant="secondary"
            onPress={() => {
              goBack();
            }}
          />
        </>
      }
    >
      <InfoList
        items={[
          { icon: "trash", text: t("deleteAccount.item1") },
          { icon: "star", text: t("deleteAccount.item2") },
          { icon: "lock", text: t("deleteAccount.item3") },
        ]}
      />
      <Checkbox
        label={t("deleteAccount.acknowledge")}
        checked={acknowledged}
        onChange={setAcknowledged}
      />
      <TextField
        label={t("deleteAccount.confirm")}
        placeholder={CONFIRMATION}
        value={typed}
        onChangeText={setTyped}
        autoCapitalize="none"
      />
      {error !== null ? <FieldError message={error} /> : null}
    </SubScreen>
  );
}
