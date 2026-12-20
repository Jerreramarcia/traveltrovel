import { Button, colors, fonts, radius, spacing, Text } from "@app/ui";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, StyleSheet, Text as NativeText, View } from "react-native";

export type StateAction = { label: string; onPress: () => void };

export type StateScreenProps = {
  /** `error`: algo falló en el servidor; `offline`: sin red; `success`: hecho; `loading`: cargando. */
  kind: "error" | "success" | "loading" | "offline";
  /** Sustituye al título genérico del tipo. */
  title?: string;
  /** Sustituye al texto genérico del tipo. */
  message?: string;
  /** «Reintentar» en `error` y `offline`; «Continuar» en `success` (los textos se pueden cambiar). */
  primary?: StateAction;
  secondary?: StateAction;
};

/** Estados genéricos a pantalla completa: error, éxito, cargando y sin conexión. */
export function StateScreen({ kind, title, message, primary, secondary }: StateScreenProps) {
  const { t } = useTranslation();
  const copy = {
    error: { title: t("state.errorTitle"), body: t("state.errorBody") },
    offline: { title: t("state.offlineTitle"), body: t("state.offlineBody") },
    success: { title: t("state.successTitle"), body: t("state.successBody") },
    loading: { title: t("state.loading"), body: null },
  }[kind];
  return (
    <View style={styles.screen} accessibilityLiveRegion="polite">
      {kind === "loading" ? (
        <ActivityIndicator color={colors.accent} />
      ) : (
        <NativeText style={[styles.badge, kind === "success" && styles.badgeSuccess]}>
          {kind === "success" ? t("state.successBadge") : t("state.errorBadge")}
        </NativeText>
      )}
      <Text variant="heading">{title ?? copy.title}</Text>
      {(message ?? copy.body) !== null ? (
        <Text variant="secondary">{message ?? copy.body}</Text>
      ) : null}
      {primary !== undefined ? <Button label={primary.label} onPress={primary.onPress} /> : null}
      {secondary !== undefined ? (
        <Button label={secondary.label} variant="secondary" onPress={secondary.onPress} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: "center", gap: spacing.md, padding: spacing.xl },
  badge: {
    alignSelf: "flex-start",
    fontFamily: fonts.body,
    fontSize: 12.5,
    fontWeight: "600",
    color: "#B3261E",
    backgroundColor: "#FFFFFF",
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    overflow: "hidden",
  },
  badgeSuccess: { color: colors.accent, backgroundColor: colors.accentLight },
});
