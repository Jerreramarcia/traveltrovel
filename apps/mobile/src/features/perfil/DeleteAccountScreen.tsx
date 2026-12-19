import { Button, Text } from "@app/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { sessionStore } from "../../lib/session";
import { authErrorKey, Checkbox, FieldError, TextField } from "../identidad";
import { deleteMyAccount } from "./api";
import { SubScreen } from "./ui";
import { useForgetProfile } from "./useProfile";

const CONFIRMATION = "ELIMINAR";

/**
 * Eliminar la cuenta. Tras el 204 la identidad ya no existe: se vacía el almacén local SIN
 * llamar a `salir` y se lleva a «Tu cuenta se ha eliminado».
 */
export function DeleteAccountScreen() {
  const { t } = useTranslation();
  const router = useRouter();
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
    await sessionStore.clear();
    forgetProfile();
  }

  return (
    <SubScreen title={t("deleteAccount.title")} subtitle={t("deleteAccount.subtitle")}>
      <Text>• {t("deleteAccount.item1")}</Text>
      <Text>• {t("deleteAccount.item2")}</Text>
      <Text>• {t("deleteAccount.item3")}</Text>
      <Checkbox
        label={t("deleteAccount.acknowledge")}
        checked={acknowledged}
        onChange={setAcknowledged}
      />
      <TextField
        label={t("deleteAccount.confirm")}
        value={typed}
        onChangeText={setTyped}
        autoCapitalize="none"
      />
      {error !== null ? <FieldError message={error} /> : null}
      <Button
        label={t("deleteAccount.submit")}
        disabled={!enabled}
        onPress={() => {
          void remove();
        }}
      />
    </SubScreen>
  );
}
