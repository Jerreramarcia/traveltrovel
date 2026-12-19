import { colors, spacing, Text } from "@app/ui";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import type { AppConfig } from "../../config";
import { useSystemStatus } from "./useSystemStatus";

export type ApiStatusBannerProps = {
  environment: AppConfig["environment"];
};

/** Muestra a qué API habla la app (`API: ok · staging`). Nunca en producción. */
export function ApiStatusBanner({ environment }: ApiStatusBannerProps) {
  const { t } = useTranslation();
  const { data } = useSystemStatus();
  if (environment === "production" || data === undefined) return null;
  return (
    <View style={styles.banner}>
      <Text variant="secondary">
        {t("status.banner", { status: data.status, environment: data.environment })}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    backgroundColor: colors.accentLight,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xs,
    alignItems: "center",
  },
});
