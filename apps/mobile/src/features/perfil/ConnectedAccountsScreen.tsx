import {
  Button,
  colors,
  Icon,
  type IconName,
  iconSize,
  radius,
  spacing,
  typography,
} from "@app/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { authErrorKey, useSession } from "../identidad";
import { FieldError } from "../../ui";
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
    <SubScreen
      title={t("connectedAccounts.title")}
      subtitle={t("connectedAccounts.subtitle")}
      gap={spacing.sm}
    >
      {query.isError ? <FieldError message={t("auth.errors.unavailable")} /> : null}
      {methods.includes("password") ? (
        <AccountCard icon="mail" name={t("connectedAccounts.password")} connected />
      ) : null}
      {methods.includes("google") ? (
        <AccountCard
          icon="globe"
          name={t("connectedAccounts.google")}
          connected
          action={
            <Button
              label={t("connectedAccounts.disconnect")}
              variant="secondary"
              size="compact"
              disabled={busy}
              onPress={() => {
                void disconnect();
              }}
            />
          }
        />
      ) : null}
      {error !== null ? <FieldError message={error} /> : null}
      <AccountCard
        icon="user"
        name={t("connectedAccounts.apple")}
        detail={t("connectedAccounts.soon")}
      />
    </SubScreen>
  );
}

type AccountCardProps = {
  icon: IconName;
  name: string;
  detail?: string;
  connected?: boolean;
  action?: ReactNode;
};

/** Tarjeta de un método de acceso: icono en cuadro, nombre, detalle y acción opcional. */
function AccountCard({ icon, name, detail, connected = false, action }: AccountCardProps) {
  return (
    <View style={styles.card}>
      <View style={[styles.tile, connected && styles.tileConnected]}>
        <Icon
          name={icon}
          size={iconSize.row}
          color={connected ? colors.accent : colors.textSecondary}
        />
      </View>
      <View style={styles.text}>
        <NativeText style={styles.name}>{name}</NativeText>
        {detail !== undefined ? <NativeText style={styles.detail}>{detail}</NativeText> : null}
      </View>
      {action}
    </View>
  );
}

// Cuadro del icono de los bocetos: 44 con radio 12.
const TILE = 44;

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.sm2,
    backgroundColor: colors.white,
    borderRadius: radius.sm,
  },
  tile: {
    width: TILE,
    height: TILE,
    borderRadius: radius.input,
    backgroundColor: colors.background,
    alignItems: "center",
    justifyContent: "center",
  },
  tileConnected: { backgroundColor: colors.accentLight },
  text: { flex: 1, minWidth: 0 },
  name: { ...typography.bodyStrong, color: colors.text },
  detail: { ...typography.captionSmall, color: colors.textSecondary },
});
