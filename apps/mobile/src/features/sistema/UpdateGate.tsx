import { isVersionBelow } from "@app/shared";
import { Button, colors, spacing, Text } from "@app/ui";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { useSystemStatus } from "./useSystemStatus";

export type UpdateGateProps = {
  currentVersion: string;
  children: ReactNode;
};

/**
 * Bloquea la app si su versión es menor que la mínima de la API. Si la API no
 * responde o está degradada, no bloquea: avisa y deja seguir.
 */
export function UpdateGate({ currentVersion, children }: UpdateGateProps) {
  const { t } = useTranslation();
  const { data, isError, refetch } = useSystemStatus();

  const minAppVersion = data?.minAppVersion ?? null;
  if (minAppVersion !== null && isVersionBelow(currentVersion, minAppVersion)) {
    return (
      <View style={styles.blocked}>
        <Text variant="heading">{t("update.title")}</Text>
        <Text>{t("update.body")}</Text>
      </View>
    );
  }

  const offline = isError || data?.status === "degraded";
  return (
    <View style={styles.fill}>
      {offline && (
        <View style={styles.notice}>
          <Text variant="secondary">{t("status.offline")}</Text>
          <Button
            label={t("status.retry")}
            variant="secondary"
            onPress={() => {
              void refetch();
            }}
          />
        </View>
      )}
      <View style={styles.fill}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  blocked: {
    flex: 1,
    justifyContent: "center",
    gap: spacing.md,
    padding: spacing.xl,
    backgroundColor: colors.background,
  },
  notice: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    backgroundColor: colors.accentLight,
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
  },
});
