import { Button, Text } from "@app/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { authErrorKey, FieldError, useSession } from "../identidad";
import { getLoginMethods, unlinkGoogle } from "./api";
import { SubScreen } from "./ui";

/**
 * Los métodos de acceso. La API solo permite listarlos y desconectar Google: conectarlo se
 * hace entrando con Google desde la pantalla de acceso (no hay ruta para enlazarlo con sesión).
 */
export function ConnectedAccountsScreen() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { session, status } = useSession();
  const key = ["identidad", "cuentas", session?.user.id] as const;
  const query = useQuery({
    queryKey: key,
    enabled: status === "signedIn",
    queryFn: async () => {
      const result = await getLoginMethods();
      if (!result.ok) throw new Error(`cuentas: ${String(result.status)}`);
      return result.data.methods;
    },
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function disconnect() {
    setBusy(true);
    setError(null);
    const result = await unlinkGoogle();
    if (result.ok) await queryClient.invalidateQueries({ queryKey: key });
    else
      setError(
        result.code === "LAST_LOGIN_METHOD"
          ? t("connectedAccounts.lastMethod")
          : t(authErrorKey(result)),
      );
    setBusy(false);
  }

  const methods = query.data ?? [];
  return (
    <SubScreen title={t("connectedAccounts.title")} subtitle={t("connectedAccounts.subtitle")}>
      {query.isError ? <FieldError message={t("auth.errors.unavailable")} /> : null}
      {methods.includes("password") ? <Text>{t("connectedAccounts.password")}</Text> : null}
      {methods.includes("google") ? (
        <>
          <Text>{t("connectedAccounts.google")}</Text>
          <Button
            label={t("connectedAccounts.disconnect")}
            variant="secondary"
            disabled={busy}
            onPress={() => {
              void disconnect();
            }}
          />
        </>
      ) : query.data !== undefined ? (
        <Text variant="secondary">{t("connectedAccounts.linkSoon")}</Text>
      ) : null}
      {error !== null ? <FieldError message={error} /> : null}
      <Text variant="secondary">
        {t("connectedAccounts.apple")} · {t("connectedAccounts.soon")}
      </Text>
    </SubScreen>
  );
}
